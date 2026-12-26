#!/usr/bin/env bash
# Rebuilds all published data from scratch and tests it.
#   pipeline/run_all.sh            full run (downloads are cached in pipeline/cache/)
#   pipeline/run_all.sh --clean    also delete previous build output first
#   pipeline/run_all.sh --sample   the small test dataset (a few countries, ~3 minutes; D63)
set -euo pipefail   # stop at the first failing step
cd "$(dirname "$0")/.."
ROOT=$PWD
step() { printf '\n== %s ==  (%s)\n' "$1" "$(date +%H:%M:%S)"; }

for arg in "$@"; do
  case "$arg" in
    --sample) export PIPELINE_SAMPLE=1 ;;
    --clean)  CLEAN=1 ;;
    *) echo "unknown option: $arg"; exit 2 ;;
  esac
done
if [ -n "${CLEAN:-}" ]; then
  if [ -n "${PIPELINE_SAMPLE:-}" ]; then rm -rf build-sample dist-sample/data; else rm -rf build dist; fi
fi

step "1/7 tools";       pipeline/setup.sh
cd pipeline
PY="$ROOT/.venv/bin/python"
step "2/7 download";    $PY download.py
step "3/7 regions";     $PY build_regions.py
step "4/7 cities";      $PY build_cities.py > /dev/null
                        echo "report: build/cities.report.json"
                        $PY build_places.py
                        $PY build_water.py
                        $PY fetch_region_flags.py      # region flag files from our archive (D64)
                        $PY build_flags.py
step "5/7 map tiles";   $PY build_tiles.py
step "6/7 publish";     $PY publish.py
                        # country drawings, satellite pictures, continent maps and city sizes, shipped with the app (D80, D87, D96, D97); need every country
                        if [ -z "${PIPELINE_SAMPLE:-}" ]; then $PY build_outlines.py; $PY build_satellite.py; $PY build_continents.py; $PY build_big_cities.py; fi
cd "$ROOT"
step "7/7 tests";       $PY -m pytest -q pipeline/tests
                        npm test --silent
if [ -n "${PIPELINE_SAMPLE:-}" ]; then echo; echo "Done (sample). Output: dist-sample/data/"; else echo; echo "Done. Upload-ready files: dist/data/"; fi
