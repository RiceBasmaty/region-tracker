"""Cut the small test dataset (DECISIONS D63) from the real, downloaded inputs.

    cd pipeline && ../.venv/bin/python make_sample.py

Keeps only the countries in data/sample.json: their Overture division areas, their GeoNames cities
and those cities' alternate names; Natural Earth and countryInfo are small and copied whole.
Writes the inputs to pipeline/cache-sample/ (what `run_all.sh --sample` reads) and one archive,
dist-sample/fixtures/sample-<overture>-<hash>.tar.gz, plus its name and checksum in data/sample.json.
Upload the archive with `npm run upload:data -- --fixture <path>` so CI can download it.

The archive is byte-for-byte reproducible (fixed timestamps and order), so the same inputs always
give the same name and checksum.
"""
import gzip
import hashlib
import io
import json
import shutil
import sys
import tarfile
import zipfile
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

import config as C

if C.SAMPLE:
    sys.exit("Run make_sample.py without PIPELINE_SAMPLE: it reads the full inputs.")

FULL = C.PIPELINE / "cache"
OUT = C.PIPELINE / "cache-sample"
SPEC_PATH = C.ROOT / "data" / "sample.json"
SUBTYPES = ["country", "dependency", "region", "macrocounty", "county"]   # the ones build_regions reads
FIXED_DATE = (2020, 1, 1, 0, 0, 0)


def write_zip(dest, members):
    """members: [(name, bytes)]; fixed timestamps so the archive is reproducible."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in members:
            z.writestr(zipfile.ZipInfo(name, FIXED_DATE), data, compress_type=zipfile.ZIP_DEFLATED)


def main():
    spec = json.loads(SPEC_PATH.read_text("utf-8"))
    countries = spec["countries"]
    full_overture = FULL / "overture" / C.OVERTURE_RELEASE
    files = sorted(full_overture.glob("division_area-*.parquet"))
    if not files:
        sys.exit("No full inputs in pipeline/cache. Run pipeline/run_all.sh (or download.py) first.")
    if OUT.exists():
        shutil.rmtree(OUT)

    # Overture: one file with every division area of the sample countries.
    filters = [("subtype", "in", SUBTYPES), ("class", "=", "land"), ("country", "in", countries)]
    table = pa.concat_tables([pq.read_table(f, filters=filters) for f in files])
    table = table.sort_by([("country", "ascending"), ("id", "ascending")])
    dest = OUT / "overture" / C.OVERTURE_RELEASE / "division_area-00000.parquet"
    dest.parent.mkdir(parents=True, exist_ok=True)
    pq.write_table(table, dest, compression="zstd")
    print(f"overture: {table.num_rows} areas, {dest.stat().st_size / 1e6:.1f} MB")

    # GeoNames: cities of the sample countries, and only their alternate names.
    with zipfile.ZipFile(FULL / "geonames" / "cities1000.zip") as z:
        lines = z.read("cities1000.txt").decode("utf-8").splitlines(keepends=True)
    keep = [l for l in lines if l.split("\t")[8] in countries]
    ids = {l.split("\t", 1)[0] for l in keep}
    write_zip(OUT / "geonames" / "cities1000.zip", [("cities1000.txt", "".join(keep).encode())])
    print(f"geonames: {len(keep)} cities")
    with zipfile.ZipFile(FULL / "geonames" / "alternateNamesV2.zip") as z:
        alt = io.BytesIO()
        with z.open("alternateNamesV2.txt") as f:
            for raw in f:
                if raw.split(b"\t", 2)[1].decode() in ids:
                    alt.write(raw)
        langs = z.read("iso-languagecodes.txt")
    write_zip(OUT / "geonames" / "alternateNamesV2.zip", [("iso-languagecodes.txt", langs), ("alternateNamesV2.txt", alt.getvalue())])
    shutil.copy(FULL / "geonames" / "countryInfo.txt", OUT / "geonames" / "countryInfo.txt")
    n_alt = alt.getvalue().count(b"\n")
    print(f"geonames: {n_alt} alternate names")

    for name in C.NATURAL_EARTH_FILES:
        (OUT / "naturalearth").mkdir(parents=True, exist_ok=True)
        shutil.copy(FULL / "naturalearth" / name, OUT / "naturalearth" / name)

    # One reproducible archive: sorted members, fixed owner and time, gzip without a timestamp.
    tar_bytes = io.BytesIO()
    with tarfile.open(fileobj=tar_bytes, mode="w") as tar:
        for path in sorted(p for p in OUT.rglob("*") if p.is_file()):
            info = tar.gettarinfo(str(path), arcname=str(path.relative_to(OUT)))
            info.mtime, info.uid, info.gid, info.uname, info.gname = 0, 0, 0, "", ""
            with open(path, "rb") as f:
                tar.addfile(info, f)
    gz = io.BytesIO()
    with gzip.GzipFile(fileobj=gz, mode="wb", mtime=0) as g:
        g.write(tar_bytes.getvalue())
    data = gz.getvalue()
    digest = hashlib.sha256(data).hexdigest()
    name = f"sample-{C.OVERTURE_RELEASE}-{digest[:10]}.tar.gz"
    archive = C.ROOT / "dist-sample" / "fixtures" / name
    archive.parent.mkdir(parents=True, exist_ok=True)
    archive.write_bytes(data)

    spec.update({"overtureRelease": C.OVERTURE_RELEASE, "file": name, "sha256": digest, "bytes": len(data)})
    SPEC_PATH.write_text(json.dumps(spec, indent=2, ensure_ascii=False) + "\n", "utf-8")
    print(f"archive: {archive.relative_to(C.ROOT)} ({len(data) / 1e6:.1f} MB)\n"
          f"next: npm run upload:data -- --fixture {archive.relative_to(C.ROOT)}")


if __name__ == "__main__":
    main()
