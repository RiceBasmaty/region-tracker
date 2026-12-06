"""Step: flags (DECISIONS D64). Writes dist/data/v<version>/flags/<CODE>.svg and flags.v<version>.json.

Country and territory flags come from the pinned flag-icons set (MIT). Rule: a place shows its own
flag when the set has one; data/flag-overrides.csv lists the exceptions, each with a reason;
everything else (most disputed areas, D8) gets no file and the app shows a neutral placeholder.
Every file is cleaned (flagsvg.py) and size-checked, and the JSON records source and licence per flag,
which the app's credits are generated from.
"""
import csv
import io
import json
import re
import sys
import tarfile

import config as C
from flagsvg import UnsafeSvg, clean_svg


def aspect(svg: bytes) -> float:
    vb = re.search(rb'viewBox="([^"]+)"', svg)
    nums = [float(v) for v in re.findall(rb"-?[\d.]+(?:e-?\d+)?", vb.group(1))] if vb else []
    return nums[2] / nums[3] if len(nums) == 4 and nums[3] else 4 / 3


def read_overrides():
    with open(C.FLAG_OVERRIDES, encoding="utf-8") as f:
        rows = list(csv.DictReader(l for l in f if not l.startswith("#")))
    out = {}
    for r in rows:
        if not r["reason"].strip():
            sys.exit(f"flag-overrides.csv: row without a reason: {r}")
        out[r["country"].strip()] = r["flag"].strip() or None
    return out


def main():
    fi = C.FLAG_ICONS
    countries = json.loads((C.BUILD / "countries.meta.json").read_text("utf-8"))
    overrides = read_overrides()
    with tarfile.open(C.FLAGS_CACHE / f"flag-icons-{fi['version']}.tgz") as tar:
        svgs = {m.name.rsplit("/", 1)[-1][:-4]: m for m in tar.getmembers()
                if m.isfile() and m.name.startswith("package/flags/4x3/") and m.name.endswith(".svg")}
        out_dir = C.DIST / "flags"
        out_dir.mkdir(parents=True, exist_ok=True)
        for old in out_dir.glob("*.svg"):
            old.unlink()
        meta, missing = {}, []
        for cc in sorted(countries):
            name = overrides[cc] if cc in overrides else cc.lower()
            if name is None or name not in svgs:
                if cc in overrides and name is not None:
                    sys.exit(f"flag-overrides.csv: {cc} -> {name}.svg is not in flag-icons {fi['version']}")
                missing.append(cc)
                continue
            try:
                svg = clean_svg(tar.extractfile(svgs[name]).read())
            except UnsafeSvg as e:
                sys.exit(f"flag {name}.svg: {e}")
            if len(svg) > C.FLAG_MAX_BYTES:
                sys.exit(f"flag {name}.svg is {len(svg)} bytes (limit {C.FLAG_MAX_BYTES})")
            (out_dir / f"{cc}.svg").write_bytes(svg)
            meta[cc] = {"set": "flag-icons", "file": f"{name}.svg"}
    # Region flags: the files chosen in data/region-flags.json (fetch_region_flags.py), cleaned like the rest.
    regions = json.loads((C.BUILD / "regions.meta.json").read_text("utf-8"))
    spec_path = C.ROOT / "data" / "region-flags.json"
    spec = json.loads(spec_path.read_text("utf-8")) if spec_path.exists() else {"flags": {}}
    files_dir = C.PIPELINE / "cache" / "flags" / "regions" / "files"
    skipped = {}
    for key, f in sorted(spec["flags"].items()):
        if key not in regions:
            continue   # region gone in this map data (or not in the sample)
        path = files_dir / f["file"]
        if not path.exists():
            skipped[key] = f"{f['title']}: not downloaded"
            continue
        try:
            svg = clean_svg(path.read_bytes())
        except Exception as e:   # broken or unsafe: the region shows its country's flag, and the report says why
            skipped[key] = f"{f['title']}: {e}"
            continue
        if len(svg) > C.FLAG_MAX_BYTES:
            skipped[key] = f"{f['title']}: {len(svg)} bytes"
            continue
        (out_dir / f"{key}.svg").write_bytes(svg)
        meta[key] = {"set": "commons", "title": f["title"], "page": f["page"], "author": f["author"][:200],
                     "licence": f["licence"], "licence_url": f["licence_url"]}
        # The app fills a 4:3 box. Wide flags (up to 2:1) lose a little at the edges; square and upright ones
        # (Swiss, Liechtenstein banners) would lose most of the drawing, so they're shown whole instead.
        if not 1.2 <= aspect(svg) <= 2.1:
            meta[key]["fit"] = "contain"
    region_count = sum(1 for k in meta if "-" in k)

    sources = {"flag-icons": {"name": f"flag-icons {fi['version']}", "author": fi["author"], "licence": fi["licence"], "url": fi["home"]}}
    (C.DIST / f"flags.v{C.DATA_VERSION}.json").write_text(
        json.dumps({"sources": sources, "flags": meta}, ensure_ascii=False, separators=(",", ":")), "utf-8")
    report = {"countries": len(countries), "country_flags": len(meta) - region_count, "placeholder": missing,
              "regions": len(regions), "region_flags": region_count, "region_flags_skipped": skipped}
    (C.BUILD / "flags.report.json").write_text(json.dumps(report, indent=2))
    print(f"flags: {len(meta) - region_count} of {len(countries)} countries/territories (placeholder: {' '.join(missing) or 'none'}); "
          f"{region_count} of {len(regions)} regions have their own flag ({len(skipped)} files skipped, see build/flags.report.json)")


if __name__ == "__main__":
    main()
