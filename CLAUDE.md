# Utmark

Repository: `region-tracker`. The product was called Region Tracker until 2026-12-05 (D45), then Regions until 2026-12-08 (D65).

A web app where a user logs the cities they've visited. Each city fills in its region (and country) on a world map that can be viewed flat or as a globe.

## Working with Dmitry (read first)

- Dmitry is the product owner, **not a developer**. You make all technical decisions.
- Explain each decision in 1–2 plain-language sentences (what you chose, why, what it costs). No jargon without a short explanation.
- Record every significant decision in `DECISIONS.md` (date, decision, reason, alternatives considered).
- Ask Dmitry only about product and design questions: what the user sees, says, or clicks. Ask before anything hard to undo (data model changes after launch, licences, paid services).
- He is very particular about design and wants the product **built to last**: durable, scalable to high traffic, resistant to abuse and DDoS, easy to customise and troubleshoot. That matters more than shipping fast.
- After each phase, give him a short demo checklist he can click through himself.

## Core user flow (must match exactly)

1. User types a city name in the search bar.
2. **From the 2nd character** (decided 2026-11-14 so short names like `東京` work), suggestions appear, formatted `City, Region, CC`, for example `Paris, Île-de-France, FR`. Territories without an ISO country code show their name instead of a code (`Gaza, Gaza Governorate, Gaza Strip`).
3. User clicks a suggestion. The app:
   - saves the city to the user's **visited cities** list,
   - marks the city with a dot on the map,
   - fills in its region (and country) as visited,
   - flies the camera to it.
4. User repeats this to add every city they've visited.
5. Clicking any region on the map shows its name and country, whether it's visited, and the visited cities inside it.

Search requirements:
- Ignore accents and case: `ile` finds `Île-de-France`, `goteborg` finds `Göteborg`.
- Match alternate and English names (e.g. `Moskva` and `Moscow`).
- Rank by population, so `Paris, Île-de-France, FR` comes before `Paris, Texas, US`.
- Same-name cities must be distinguishable by the region and country shown.
- Keyboard: arrow keys, Enter to select, Esc to close.
- Adding a city that's already saved does nothing except fly to it; never create duplicates.

Visited cities:
- Kept as a list with search, sort and delete.
- Deleting the last city in a region un-highlights that region (regions are derived; see rules below).

## Non-negotiable data rules

1. **The city is the source of truth.** (From the Nature places phase, D108, a saved place can also be a nature place, `kind: 'nature'`, id `wd:<QID>`, which fills its region the same way; D69.) Store visits as cities (`cityId, name, lat, lon, countryIso, regionId, addedAt`; MVP 1 adds `source, updatedAt, deletedAt` for sync, D53). A visit is identified by user + `cityId`, so one city can never be saved twice. Visited regions and countries are always **derived** from the stored cities, never stored as independent truth.
2. **Regions are OSM `admin_level = 4`**, sourced from Overture Maps *divisions*. If a country has no level-4 units, fall back to the nearest available level (3, then 5, then 6). Keep a small override table (`data/region-overrides.*`) for exceptions, and document each one. Some countries use a different level by decision (`data/region-levels.csv`, DECISIONS D36, D41): UK ceremonial counties / council areas, Slovenia, North Macedonia and Malta statistical regions, Serbia districts, France's 22 historical regions.
3. **Region keys are ISO 3166-2 codes** (e.g. `FR-IDF`, `SE-AB`). Use a documented fallback ID only where ISO has no code.
4. **A city's region is precomputed at build time** with a spatial join (point-in-polygon) and shipped inside the city index. The browser does no geometry lookups for indexed cities. A runtime point-in-polygon fallback is fine for places that aren't in the index.
5. **Data pipeline is reproducible.** Scripts in `/pipeline`, pinned to an Overture release (e.g. `2026-10-21.0`), re-runnable from scratch. Generated files are versioned (e.g. `regions.v2026-10.pmtiles`) so caches never serve mismatched data.
6. **Licences and attribution.** Overture/OSM data is ODbL: show visible attribution in the map; keep the derived boundary data separate from user data. City data source licence (e.g. GeoNames CC BY 4.0) must also be attributed. Do not use GADM (non-commercial licence).
7. **Disputed borders:** use Overture's neutral default view (decided by Dmitry 2026-11-14, DECISIONS D8): disputed areas are their own territories (Kosovo, Gaza Strip, West Bank, Golan, Kuril islands…) and Crimea is shown inside Ukraine. Keep it switchable later if Overture ships perspectives. Only the 193 UN member states count as "countries" (D16).

## Architecture direction (you may change with a recorded reason)

- **Static-first, local-first.** Everything that is the same for all users (app, map tiles, city index, flags, shapes) is static files on a CDN. User data lives on the device first (IndexedDB), with export and import, and works signed out and offline.
- **Installable web app (PWA)** for phone and desktop in the MVP; store apps follow the web launch (D46, D107).
- **Map:** MapLibre GL JS (v6) with a flat map/globe toggle; region fills via `feature-state`; boundaries served as PMTiles.
- **Basemap:** a minimal custom style (land, water, lakes, major rivers, borders, a clear text hierarchy by size and weight, no uppercase), not a busy street map. Built from our own data plus Natural Earth (D19, D42, D43).
- **City index:** built from GeoNames `cities1000` (or Overture localities if you have a good reason), sharded by name prefix so each search loads only a small file.
- **Hosting:** Cloudflare Pages (app) and R2 (tiles and index), with long cache headers on versioned files.
- **Accounts and sync in the MVP, optional for the user (D47):** Supabase in the EU (Postgres + Auth, row-level security on every table). Sign-in with Google and an email link; Apple comes with the iOS app (D48). One live row per user and city (D53). The device copy stays primary; sync runs in the background.
- **One shared core:** `shared/` holds every piece of logic that decides a number (search, derived regions, statistics, sync rules), with no browser code, so a later iOS app shows the same numbers.
- **Frontend framework, build tool, libraries:** your call. Optimise for small bundle size, long-term maintainability, and easy theming.

## Design and quality bar

- The **Utmark design system** (D72): chalk (light) and night (dark) themes, Utmark Display / Inter / Geist Mono, left bar + paper sheet shell, glass map controls, sentence case, no emoji. All colours, type, spacing and radii live in **one design-tokens file** (`app/src/styles/tokens.css`) so the look can be changed in one place. The map's one colour scale shades regions by city count, in three steps: 1–2, 3–4, 5+ (D94). Continent palettes are only for a continent's or country's own page and for their cards on Stats (D94–D96).
- Performance budget: first map frame under 2 s on a mid-range phone on 4G; search suggestions under 100 ms after a keystroke.
- Accessibility: WCAG 2.1 AA contrast, full keyboard use, screen-reader labels on search, list and popups.
- Responsive: works on a phone and a desktop. Up to 760 px wide the phone layout applies (D99–D102): full-screen map, floating tab bar with a plus, pull-up sheets; its styles live in `app/src/styles/mobile.css`.
- Errors are handled visibly and politely (offline, tiles failed to load, empty search).
- Tests: data-pipeline checks (e.g. Paris → `FR-IDF`, Stockholm → `SE-AB`, New York → `US-NY`, Tokyo → `JP-13`) plus unit tests for search ranking and the derived-region logic.

## Phases

Built so far: 0 data pipeline, 1 map shell, 2 add a city, 3 map-first adding + region levels, 3.1 map readability; MVP 1 foundations, MVP 2 flags, MVP 5 design glow-up (moved ahead, D76). All ✅.

The MVP (decided 2026-12-05, D45–D53; full plan and task list in the shared doc *Regions — MVP North Star*, short version in `ROADMAP.md`):

- **Set-up:** repo aligned with the plan, accounts, domain.
- **MVP 1. Foundations:** sync-ready data model, typed shared core, navigation (Map · Stats · Profile), Profile, cities list, export/import, tokens and shared components, CI, preview deploys.
- **MVP 2. Flags:** country flags and licensed region flags.
- **MVP 3. Statistics v1:** Places tab (D88): World (grid, countries table), 7 continent pages, country pages, Cities list; Stats as one page with Records; share images. Built only from saved cities; no visit dates. Structure: `docs/product-structure.md`.
- **Nature places, after MVP 4, during the web beta (D108; only the `kind` field comes before sync):** catalogue from a committed Wikidata snapshot, about 11,200 places (D82, D86; built), `kind` field on visits, search, map, Stats. Design approved (D83–D84).
- **MVP 4. Accounts, sync and PWA:** Supabase, sync, offline, security headers, rate limits, error logging; fast start imports (D70). Plan: `docs/plan-fast-start-and-nature-places.md`.
- **MVP 5. Design glow-up:** ✅ the Utmark design system applied everywhere (done before MVP 3, D72–D76).
- **MVP 6. Launch:** domain, privacy policy, audits, closed beta, public.
- **Store apps (D107):** iPhone and Android, a few weeks after the web launch, with Sign in with Apple. How they are built is still open.

Not in the MVP: trips, visit dates, routes, photos, friends. Open: whether imports keep dates (D71).

Sections: Map · Places · Stats · Trips (after the MVP) · Profile (D88). Seven continents (D68).

Definition of done for each phase: it works, it's tested, `DECISIONS.md` is updated, `README.md` explains how to run it, and Dmitry has a click-through checklist.
