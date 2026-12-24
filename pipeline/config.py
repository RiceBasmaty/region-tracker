"""Single place for every pinned input and output path of the data pipeline.

Bumping OVERTURE_RELEASE (and DATA_VERSION) and re-running `run_all.sh`
rebuilds everything from scratch under new, versioned file names, so a CDN
can never mix old and new data.
"""
import json
import os
from pathlib import Path

_VERSION = json.loads((Path(__file__).resolve().parent.parent / "data" / "data-version.json").read_text("utf-8"))

# ---- Pinned inputs ---------------------------------------------------------
OVERTURE_RELEASE = _VERSION["overtureRelease"]      # set in data/data-version.json
OVERTURE_BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com"
OVERTURE_TYPES = ["division_area"]          # all we need for regions/countries

GEONAMES_BASE = "https://download.geonames.org/export/dump"
GEONAMES_FILES = ["cities1000.zip", "alternateNamesV2.zip", "countryInfo.txt"]

# Natural Earth (public domain): lakes and rivers for orientation (D42). Downloaded once and
# reused, like GeoNames; the SHA-256 in build/inputs.json identifies the exact files.
NATURAL_EARTH_BASE = "https://naciscdn.org/naturalearth/10m/physical"
NATURAL_EARTH_FILES = ["ne_10m_lakes.zip", "ne_10m_rivers_lake_centerlines.zip"]

# Country flags (D64): the flag-icons set, MIT licence, pinned by version and npm integrity hash.
FLAG_ICONS = {
    "version": "7.6.0",
    "url": "https://registry.npmjs.org/flag-icons/-/flag-icons-7.6.0.tgz",
    "integrity": "sha512-hir/PsXwr0EESyizKrXJzmkzpLIMf+1vlNKLqAfvdh+bsU94a7LYWTiubkHKqptGoCPzOUGcm6c4PfC9/BaGSQ==",
    "licence": "MIT",
    "author": "Panayiotis Lipiridis and flag-icons contributors",
    "home": "https://github.com/lipis/flag-icons",
}
FLAG_MAX_BYTES = 250_000         # largest country flag (Serbia, with its coat of arms) is ~180 KB
# GeoNames has no versioned releases; the download date + SHA-256 of each file
# is written to build/manifest.json so any build can be traced to its inputs.

# ---- Output versioning -----------------------------------------------------
DATA_VERSION = _VERSION["dataVersion"]              # set in data/data-version.json; in every file name

# ---- Paths -----------------------------------------------------------------
ROOT = Path(__file__).resolve().parent.parent
PIPELINE = ROOT / "pipeline"

# ---- Sample mode (PIPELINE_SAMPLE=1, `run_all.sh --sample`) -----------------
# A few countries instead of the world, so CI can rebuild and test the data in minutes
# (DECISIONS D63). Inputs are a cut of the real inputs (make_sample.py), downloaded from the CDN;
# outputs go to build-sample/ and dist-sample/, never mixing with a real build.
SAMPLE = os.environ.get("PIPELINE_SAMPLE") == "1"
SAMPLE_SPEC = json.loads((ROOT / "data" / "sample.json").read_text("utf-8"))
SAMPLE_COUNTRIES = SAMPLE_SPEC["countries"]
SAMPLE_URL = f"https://data.regions.cc/fixtures/{SAMPLE_SPEC['file']}" if SAMPLE_SPEC.get("file") else None
_SUFFIX = "-sample" if SAMPLE else ""


def in_scope(code):
    """Is this country (or region key like 'FR-IDF') part of the current build? Always, outside sample mode."""
    return not SAMPLE or code.split("-")[0] in SAMPLE_COUNTRIES

CACHE = PIPELINE / f"cache{_SUFFIX}"
OVERTURE_CACHE = CACHE / "overture" / OVERTURE_RELEASE
GEONAMES_CACHE = CACHE / "geonames"
NATURAL_EARTH_CACHE = CACHE / "naturalearth"
FLAGS_CACHE = PIPELINE / "cache" / "flags"     # shared by full and sample builds (1 MB)
BUILD = ROOT / f"build{_SUFFIX}"             # intermediate files (not published)
DIST = ROOT / f"dist{_SUFFIX}" / "data" / f"v{DATA_VERSION}"   # files to upload to R2
OVERRIDES = ROOT / "data" / "region-overrides.csv"
CITY_OVERRIDES = ROOT / "data" / "city-overrides.csv"
UN_MEMBERS = ROOT / "data" / "un-member-states.txt"
REGION_LEVELS = ROOT / "data" / "region-levels.csv"
GROUPINGS = ROOT / "data" / "groupings"
NATURE_SNAPSHOT = ROOT / "data" / "nature" / "wikidata.csv"   # from fetch_nature.py (D86)
NATURE_OVERRIDES = ROOT / "data" / "nature-overrides.csv"
FLAG_OVERRIDES = ROOT / "data" / "flag-overrides.csv"
TIPPECANOE = ROOT / ".tools" / "env" / "bin" / "tippecanoe"

# ---- Tunables --------------------------------------------------------------
CITY_MIN_POPULATION = 0          # cities1000 already means pop >= 1000 (or seat of admin)
COASTAL_SNAP_KM = 25             # a city just off the land polygon (port, island) snaps to the nearest region
SHARD_MAX_ENTRIES = 600          # a search shard with more keys than this is split by one more letter
SHARD_MAX_PREFIX = 12            # ...but never deeper than 12 letters
HEAD_CITIES = 40                 # cities kept in a "head" shard (query == split prefix); must be >= MAX_SUGGESTIONS
MAX_SUGGESTIONS = 8
MIN_CHARS = 2                    # suggestions start at this many (normalised) characters; 2 so 東京 / "Ub" work
# Ranking: score = population x SCORE_EXACT (query equals the whole name) x KEY_WEIGHTS[kind of name matched].
#   kinds: 0 main/English name, 1 local-language alternate, 2 foreign-language name, 3 match starts at a later word,
#          4 alternate without a language tag (variants, old romanisations)
# Examples: "paris" -> Paris FR (2.1M) before Paris TX (25k); "bath" -> Bath GB (exact, 101k x 20)
# before Bathinda (285k); "york" -> New York (8.8M x 20 x 0.2 = 35M) before York GB (156k x 20 = 3.1M).
SCORE_EXACT = 20
KEY_WEIGHTS = [1.0, 0.3, 0.1, 0.2, 0.1]
