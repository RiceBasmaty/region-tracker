# Utmark

Repository: `region-tracker`. (Called Regions until 2026-12-08, D65.)

Log the cities you've visited; each one fills in its region and country on a world map (flat or globe).
Product brief and rules: [`CLAUDE.md`](CLAUDE.md). The plan for the remaining phases: [`ROADMAP.md`](ROADMAP.md). Why things are built the way they are: [`DECISIONS.md`](DECISIONS.md).

**Status:**
- Phase 0 (data pipeline): done.
- Phase 1 (map shell): done. Flat map and globe, hover, a region card when you click, dark mode, phone layout, error messages.
- Phase 2 (add a city): done. Search, save cities on the device, city dots, visited regions and countries, fly-to, "Added · Undo".
- Phase 3 (map-first adding + better regions): done. Cities on the map, tap a city to add it, quick-add and region search in the region card, remove from the card, UK counties, and statistical regions for Slovenia, North Macedonia and Malta, plus Serbian districts.
- Phase 3.1 (map readability): done. Text hierarchy by size and weight, fewer dots, lakes and major rivers, France's 22 historical regions, and a "Map display" panel (city dots / names).
- MVP phase 1 (foundations): done. Typed shared core, browser storage v2, navigation (Map · Stats · Profile), counter on the map, cities list, Profile (theme, units, home city, export and import, credits).
- MVP phase 2 (flags): done. Country and region flags, with the source and licence of each in Profile → Credits.
- MVP phase 5 (design glow-up, done ahead of statistics): the Utmark design system everywhere. Left bar that folds to a rail (`[`), paper sheet, glass map controls, Utmark map style, regions shaded by how many of your cities are in them (D72–D76).
- MVP phase 3 (statistics), part 1: built. Stats (`/stats`), World grid and table (`/places`), cities list (`/places/list`) (D77–D79, D88).
- The latest design system, step by step: colours, shading and country pages (D94, D95), Stats with Records (D96, D97), continent pages (D103). Next: country cards on World, share images.
- Phone layout: full-screen map, floating tab bar with a plus, pull-up sheets (D99–D102). All of it is in `app/src/styles/mobile.css`, `app/src/ui/phone.js` and `app/src/ui/sheet.js`.
- Country page (`/places/NO`): built, in the latest design (D94, D95). A drawn map on the continent's colour with Regions, Heat and Satellite, which can be pulled apart; regions that open in place to add and remove cities (D80, D87).
- Next: statistics part 2 (Continent pages, Records, share images). See [`ROADMAP.md`](ROADMAP.md).

## What Phase 0 produces

Running the pipeline creates `dist/data/v<version>/`, where the version is set in `data/data-version.json` (now `2026-10.4`). That folder gets uploaded to the CDN as-is:

| File | What it is | Size |
|---|---|---|
| `regions.v….pmtiles` | Map tiles for ~3,800 regions (French régions, Swedish län, US states, English counties…); each shape carries only its key (`FR-IDF`) and country | ~44 MB (a phone loads only the few tiles it shows) |
| `countries.v….pmtiles` | Map tiles for 272 countries/territories | ~7 MB |
| `places.v….pmtiles` | All 162k cities as map dots with a tier (capital, big, medium, town, village) for the text hierarchy | ~14 MB |
| `water.v….pmtiles` | Lakes, major rivers and lake names (Natural Earth) | ~2 MB |
| `regions.v….json` | For every region: name, local name, country, land area, bounding box, label point | ~0.5 MB |
| `countries.v….json` | For every country: name, number of regions, UN member or territory | small |
| `places/<region>.json` | Every city of one region, largest first (region card: quick-add and search) | ~3,700 files, typically 0.5 KB |
| `search/*.json` | City search index split into ~24,000 small files by first letters; one search loads one file | ~42 MB total |
| `flags/<CODE>.svg` | Country flags (`FR`) and region flags (`FR-IDF`), cleaned SVGs, 4:3 (D64) | ~1–5 KB each |
| `flags.v….json` | Which places have a flag, and the source, author and licence of each (Profile → Credits) | small |
| `manifest.json` | Sizes, checksums, input files, licences | |

Which countries use a different region level, and how their regions are grouped: `data/region-levels.csv` and `data/groupings/`.

The shared browser/Node code lives in `shared/`. It's TypeScript that Node 22 and Vite run directly, with no build step; `npm run typecheck` checks it (D54):
- `types.ts` defines the shapes every platform agrees on: a saved city (`Visit`), the `Profile`, search suggestions.
- `normalize.ts` strips accents and folds case, so `goteborg` = `Göteborg`. It's identical to `pipeline/textnorm.py`, and a test enforces that.
- `search.ts` turns a typed query into ranked suggestions such as `Paris, Île-de-France, FR`.
- `visits.ts` handles the visited-cities list (removed cities are kept with `deletedAt`, D55) and derives visited regions and countries from it, plus stats.
- `stats.ts` calculates every number on the Places and Stats pages, records included (D97); `continents.ts` says which continent each country is in (D77).
- `profile.ts` validates the profile (theme, units, home city).

## First-time setup on a Mac

1. Install [Homebrew](https://brew.sh) if you don't have it, then install Python and Node:
   ```bash
   brew install python@3.13 node@22
   ```
2. Get the code:
   ```bash
   git clone https://github.com/RiceBasmaty/region-tracker.git && cd region-tracker
   ```
3. Build the map data once. This takes about 20 minutes and downloads ~5 GB:
   ```bash
   pipeline/run_all.sh
   ```
4. Start the app and open http://localhost:5173:
   ```bash
   npm install && npm run dev
   ```

If the page says *"Map data hasn't been built on this computer yet"*, step 3 hasn't finished. Run it, then reload the page.

## Run the app (Phase 1)

The app needs the pipeline output in `dist/data/` (build it once with `pipeline/run_all.sh`, below).

```bash
npm install          # once
npm run dev          # http://localhost:5173 , live reload while editing
npm run build        # production build into dist/app/
npm run preview      # serve the production build at http://localhost:4173
npm run test:e2e     # real-browser checks of every user flow; screenshots in tests/e2e/screenshots/
npm run perf         # speed report: first map frame on an emulated mid-range phone (4G, slow 4G)
npm run upload:data  # upload dist/data to the CDN (see Publishing)
```

In the browser console, `regionTracker.map` and `regionTracker.state` help with troubleshooting. Load timing appears as `rt:map-loaded` and `rt:map-ready` in DevTools → Performance.

Where things are:
- **Map fonts:** `app/public/fonts/` (Inter Regular, Medium and SemiBold glyphs), rebuilt by `pipeline/tools/build_fonts.py` (needs `pip install fonttools brotli`). **Interface fonts:** `app/public/fonts/web/` (Utmark Display, Inter, Geist Mono, from the design system); the `-latin-ext` files with letters such as ė, ł and ş are built by `pipeline/tools/build_web_fonts.py` (D104).
- **Logo and icons:** `app/public/icons/` (mark A, wordmark, app icon) and `app/src/ui/icons.js` (the design system's line icons).
- **Look and feel:** `app/src/styles/tokens.css` (all values), `components.css` (buttons, lists, switches…), `app.css` (screen layout); D62, restyled to the Utmark design system in D72. This includes the map's text sizes (`--map-text-*`) and fonts (`--map-font-*`). Raw colours are in the *palette* section and their uses are in the *roles* section; to restyle, change the palette. The map reads its colours from there too.
- **Saved cities and profile:** stored in the browser (IndexedDB, schema v2) by `app/src/data/storage.js`, `visits-store.js` and `profile-store.js`. Removed cities stay as records with `deletedAt` set. To start fresh: DevTools → Application → Storage → Clear site data.
- **Map layers:** `app/src/map/style.js`.
- **Card text:** `app/src/ui/region-model.js`.
- **Sections and addresses:** `app/src/router.js` (`/`, `/places`, `/places/list`, `/places/europe`, `/places/FR`, `/stats`, `/profile`); the Places, Stats and Profile screens are `app/src/views/*.js`, loaded on first visit. Each Places page is one file in `app/src/views/places/`.
- **Export and import:** `shared/transfer.ts` (file formats and checks).
- **Data location:** `app/src/config.js` (set `VITE_DATA_BASE_URL` for a CDN).

## Publishing (DECISIONS D59, D60)

- **The app** deploys itself: every push to GitHub runs the checks and, when they pass, publishes the branch. `main` → https://regions-1fu.pages.dev, other branches → `https://<branch>.regions-1fu.pages.dev` (slashes become dashes). Progress: the repository's **Actions** tab.
  - One-time set-up: GitHub → repository **Settings → Secrets and variables → Actions → New repository secret**, name `CLOUDFLARE_API_TOKEN`, value: a Cloudflare API token with *Cloudflare Pages: Edit* (and *Workers R2 Storage: Edit* if CI should also upload data).
- **The map data** is uploaded by hand after the pipeline builds a new version, and *before* pushing the code that uses it:
  ```bash
  CLOUDFLARE_API_TOKEN=... npm run upload:data      # or R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY
  ```
  It's safe to re-run; only missing files are sent. Files land at `https://data.regions.cc/v<version>/`.
- The production build reads the data from `VITE_DATA_BASE_URL` (CI sets `https://data.regions.cc`); `npm run dev` keeps using your local `dist/data`.

## Run the data pipeline

Requirements: Linux or macOS, Python 3.11+, Node 22+, about 6 GB of free disk, and internet access to
`overturemaps-us-west-2.s3.amazonaws.com`, `download.geonames.org`, `registry.npmjs.org`, `data.regions.cc`, `conda.anaconda.org` and PyPI.

```bash
pipeline/run_all.sh            # everything: tools, download, build, tests
pipeline/run_all.sh --clean    # same, after deleting previous output
.venv/bin/python pipeline/build_outlines.py       # only the country drawings (20 seconds; reads the published map data)
.venv/bin/python pipeline/build_continents.py     # only the continent maps on Stats (15 seconds; reads the published map data)
.venv/bin/python pipeline/build_big_cities.py     # only the city sizes for the "Biggest city" record (a few seconds)
.venv/bin/python pipeline/build_satellite.py      # their satellite pictures (a few minutes; run after the drawings)
.venv/bin/python pipeline/build_coverage.py       # regions without cities, largest cities per country (minutes; reads the published map data)
pipeline/run_all.sh --sample   # small test dataset: 11 countries, ~1 minute (D63); output in dist-sample/
```

Sharp satellite tiles for zooming in (D87) are built on GitHub: name the countries in `data/satellite-build.json` (one entry may hold several: `"LU BE NL"`) and push. The run uploads only if everything fits the free storage. When it's done, copy the lines from its summary into `data/satellite-tiles.json`, then run `build_outlines.py` and `build_satellite.py` for those countries. If a few entries failed, fix them and name only those, with the numbers of the earlier runs as `earlierRuns`, newest first: their finished countries are uploaded too. Set the list back to `[]` before merging, or the merge builds them again.

The sample is cut from a full download with `cd pipeline && ../.venv/bin/python make_sample.py` and published with `npm run upload:data -- --fixture dist-sample/fixtures/<file>`. Re-cut it only when the inputs change (a new Overture release or GeoNames refresh).

| Step | First run | Re-run |
|---|---|---|
| Install tools (pinned) | ~1 min | seconds |
| Download (~4.7 GB Overture + ~220 MB GeoNames) | 3–15 min, depending on connection | skipped (cached, size-checked) |
| Build regions → cities → tiles → publish | ~5 min | ~5 min |
| Tests | ~30 s | ~30 s |

Run single steps from `pipeline/` with `../.venv/bin/python <step>.py`, in this order:
`download`, `build_regions`, `build_cities`, `build_tiles`, `build_water`, `fetch_region_flags`, `build_flags`, `publish`.

Nature places (parks, mountains, lakes…; DECISIONS D82–D86) are built apart from the steps above, because they need no full build:

```bash
cd pipeline
../.venv/bin/python build_nature.py    # ~1 minute: after a change in data/nature-overrides.csv or a new map-data version
../.venv/bin/python fetch_nature.py    # ~15 minutes: only to refresh the list from Wikidata; then run build_nature.py
```

To remove, rename or move one place, add a row to `data/nature-overrides.csv`. How famous a place must be is set per type in `FAME` in `build_nature.py`.

Tests only:

```bash
npm test               # search, normaliser, derived regions, storage upgrade, profile, map style, card text, colour contrast (Node)
npm run typecheck      # TypeScript check of shared/
npm run test:pipeline  # data checks: Paris→FR-IDF etc., coverage, shard sizes, tiles (Python)
```

Try the search from the terminal:

```bash
npm run demo:search -- paris goteborg moskva "new y" stockholm
```

## Troubleshooting

- **The build reports** are in `build/*.report.json`: which countries fell back to another level, which cities snapped to a region, which cities' country differs from GeoNames, shard sizes. Read these first when a number looks off.
- **After a `git pull` that changes `data/data-version.json`:** run `pipeline/run_all.sh` again (~6–10 minutes with downloads cached). The dev server tells you if the data for the current version is missing. Saved cities move to their new regions automatically.
- **A city is in the wrong region:** if the city's GeoNames point is wrong, add a row to `data/city-overrides.csv`. If the boundary is wrong, add a row to `data/region-overrides.csv`. Every row needs a reason. Then re-run.
- **Updating to a new Overture release:** change `OVERTURE_RELEASE` and `DATA_VERSION` in `pipeline/config.py`, then run `pipeline/run_all.sh --clean`. Every output file name changes, so old and new data never mix in a cache. The region-count test will flag it if a country's regions changed.
- **A download fails halfway:** just re-run. Overture files resume; GeoNames files are re-downloaded whole, and every zip is integrity-checked.
- **Flags:** `build/flags.report.json` lists the places shown with a placeholder and any region flag files that were refused. A territory that should use another country's flag goes in `data/flag-overrides.csv`. To pin or block a region flag, add a row to `data/region-flag-overrides.csv` (`region,file,reason`, where `file` is the Commons file name, empty to block). Region flags are chosen in `data/region-flags.json` (in git) and their files come from one archive on our CDN (D64). To refresh the choice from today's Wikidata:
  1. Run `cd pipeline && ../.venv/bin/python fetch_region_flags.py --lookup`. It takes about 10 minutes and needs a full build. Add `--cached` to re-check the licences without asking Wikidata again.
  2. Commit and push. The "Region flags" GitHub workflow downloads the files from Wikimedia and stores a new archive. Its summary shows the archive's name and checksum.
  3. Put those in the `archive` field of `data/region-flags.json` and commit again.
  4. Run `pipeline/run_all.sh`. On a machine that can't reach data.regions.cc, first run `npm run upload:data -- --get <archive>`.
- **Fresh city data:** GeoNames is downloaded once and then reused, so rebuilds give identical results. To get today's GeoNames, run `cd pipeline && ../.venv/bin/python download.py --refresh-geonames`, then `pipeline/run_all.sh`.

## Layout

```
app/        the web app (Vite root): index.html, src/ (map, ui, styles/tokens.css), public/fonts
pipeline/   Python build steps, config (all pinned versions in config.py), tests
shared/     JS modules used by the app and the tests (no dependencies)
data/       hand-maintained override tables (documented rows only)
tests/      Node unit tests; tests/e2e/ real-browser checks
build/      intermediate files + reports (git-ignored, rebuilt)
dist/       publishable output (git-ignored, rebuilt)
```
