"""How many people live in the world's larger cities, for the "Biggest city" record (DECISIONS D97).

Saved cities don't carry a population, and asking for every region's city list to compare them would be
hundreds of downloads. So the app ships one small file with every city of MIN_POP people or more, read
from the *published* city tiles: app/public/big-cities/v<VERSION>.json, {"<GeoNames id>": thousands of people}.

Run after a new map-data version is built or uploaded:
    .venv/bin/python pipeline/build_big_cities.py            a few seconds
"""
import gzip
import json

import mapbox_vector_tile
from pmtiles.reader import MmapSource, Reader

import config as C
from published import source

OUT = C.ROOT / "app" / "public" / "big-cities" / f"v{C.DATA_VERSION}.json"
MIN_POP = 100_000
ZOOM = 6                  # every city this large is on the map from here (build_places.py ZOOM_BY_POP)


def main():
    reader = Reader(MmapSource(open(source(f"places.v{C.DATA_VERSION}.pmtiles"), "rb")))
    people = {}
    for x in range(1 << ZOOM):
        for y in range(1 << ZOOM):
            data = reader.get(ZOOM, x, y)
            if not data:
                continue
            for f in mapbox_vector_tile.decode(gzip.decompress(data)).get("places", {}).get("features", []):
                if f["properties"]["pop"] >= MIN_POP:
                    people[int(f["properties"]["id"])] = round(f["properties"]["pop"] / 1000)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({str(i): people[i] for i in sorted(people)}, separators=(",", ":")), "utf-8")
    print(f"{len(people)} cities, {OUT.stat().st_size / 1000:.0f} KB")


if __name__ == "__main__":
    main()
