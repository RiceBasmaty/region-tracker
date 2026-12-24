"""Two small lists about which cities each place has, read from the *published* map data (DECISIONS D89, D90).

  shared/regions-without-cities.json   regions with no city in our list. Nobody can fill them, so they
                                       don't count towards a country's total.
  app/src/data/country-cities.json     the largest cities of each country, offered on its card when it is
                                       picked in the search: {"FR": [[geonameid, name, lat, lon, population, region], ...]}

Both are committed and shipped with the app. Run after a new map-data version is built or uploaded:
    .venv/bin/python pipeline/build_coverage.py        a few minutes the first time (one small file per region)
"""
import json
import urllib.error
from concurrent.futures import ThreadPoolExecutor

import config as C
from published import source

PER_COUNTRY = 12


def cities_of(region_id):
    try:
        return json.loads(source(f"places/{region_id}.json").read_text(encoding="utf-8"))["c"]
    except urllib.error.HTTPError as err:
        if err.code == 404:      # the build writes no file for a region without cities
            return []
        raise


def main():
    regions = json.loads(source(f"regions.v{C.DATA_VERSION}.json").read_text(encoding="utf-8"))
    with ThreadPoolExecutor(16) as pool:
        cities = dict(zip(regions, pool.map(cities_of, regions)))

    empty = sorted(rid for rid, found in cities.items() if not found)
    by_country = {}
    for rid, found in cities.items():
        by_country.setdefault(regions[rid]["cc"], []).extend([*city[:5], rid] for city in found[:PER_COUNTRY])
    largest = {cc: sorted(found, key=lambda c: (-c[4], c[0]))[:PER_COUNTRY] for cc, found in sorted(by_country.items()) if found}

    (C.ROOT / "shared" / "regions-without-cities.json").write_text(
        json.dumps({"dataVersion": C.DATA_VERSION, "regions": empty}, indent=1) + "\n", encoding="utf-8")
    (C.ROOT / "app" / "src" / "data" / "country-cities.json").write_text(
        json.dumps({"dataVersion": C.DATA_VERSION, "countries": largest}, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(empty)} of {len(regions)} regions have no cities; largest cities of {len(largest)} countries")


if __name__ == "__main__":
    main()
