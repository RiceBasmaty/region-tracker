# Roadmap

The MVP plan, decided by Dmitry on 2026-12-05 (DECISIONS D45–D53). The full plan and the task list per phase live in the shared doc **Regions — MVP North Star** ([link](https://claude.ai/artifact/DuvR4DPaQXwkCXiUu9XmD9), Tasks tab). This file is the short version kept with the code.

**North star:** Utmark turns every city you've visited into a filled-in region on a world map, and shows what that adds up to. The MVP is the smallest version people would keep using and show their friends: a finished map, flags, a statistics page worth sharing, and data that is safe, synced and never lost.

## Built so far

| Phase | Status |
|---|---|
| 0. Data pipeline | ✅ done |
| 1. Map shell | ✅ done |
| 2. Add a city (search) | ✅ done |
| 3. Map-first adding + better regions | ✅ done |
| 3.1 Map readability (text hierarchy, lakes, France) | ✅ done |

## MVP phases (2026-12-05)

Each phase ends at a gate. The data model comes first because everything builds on it; the app is deployed to a private preview from the first phase so every step is tested on real phones.

| MVP phase | Scope | Gate | Status |
|---|---|---|---|
| Set-up | Align the repo with the plan, record decisions, rename to Regions, accounts and domain | Repo and services ready | ✅ done (regions.cc, Cloudflare, Supabase); name Utmark (D65) |
| 1. Foundations | Sync-ready data model, typed shared core, navigation (Map · Stats · Profile), Profile, cities list, export/import, tokens and shared components, CI, preview deploys | Works on a real phone from the preview link | ✅ done 2026-12-06 |
| 2. Flags | Country flags (MIT set), region flags from Wikimedia with a licence per file, country flag as fallback | Every region card shows a flag | ✅ done 2026-12-06 (map data 2026-10.4, D64) |
| 5. Design glow-up (moved ahead, D76) | The Utmark design system on every screen and state, both themes: tokens, fonts, icons, left bar and paper sheet, glass map controls, the Utmark map style, regions shaded by city count (D72–D75); rename to Utmark in the app | Every screen matches the design system | ✅ done 2026-12-08 (later screens use it from the start) |
| 3. Statistics v1 | Places tab (D88): World (grid and countries table), 7 continent pages, country pages, Cities list; Stats as one page with Records; share images per result; pipeline adds continents, land areas, country shapes | Stats match the map; every Stats page opens in < 300 ms | 🔨 part 1 built 2026-12-24 (Overview, World, Cities; D77–D79). Part 2: Country page built (D80, D81, D87); next Continent pages, Records, share images |
| 4. Accounts, sync and PWA | Supabase sign-in (Google, email link), sync, account deletion, row-level security; installable and offline; security headers, rate limits, error logging, analytics; `kind` field on visits before sync (D69); **fast start** (D70): Quick pick, Paste a list, Google Timeline, photos from a computer, review screen | The same cities on a phone and a laptop; a new user adds 20+ places in under 5 minutes | planned |
| 6. Launch | Domain, privacy policy, credits, accessibility and speed audits, closed beta of 10–20 friends | Public launch | planned |
| 7. Store apps (D107) | iPhone and Android apps, with Sign in with Apple; how they are built is still open | In the App Store and Google Play | planned |

**Launch order (D107, Dmitry 2026-12-26):** the web version first, after a beta; the iPhone and Android apps a few weeks later. What is left and what is still proposed: [Utmark launch plan](https://claude.ai/artifact/SXvfRk6RmUEjaqhQAAW4jz).

**Nature places come after phase 4** (D108, Dmitry 2026-12-26, replaces D85), built during the web beta as the first big update. Only the `kind` field on visits comes earlier, before sync. Scope: a catalogue of well-known parks, mountains, lakes and waterfalls (D82), the `kind` field on visits, search, map markers, Places and nature records in Stats. Gate: Yellowstone fills Wyoming; a place can be added from search and from the map; the city count never includes nature. Design approved 2026-12-24 (D83, D84).

**Not in the MVP** (designed for in the data model, not built): trips, visit dates, routes, photos, friends, the scroll-driven stats story.

**Backlog (Dmitry, 2026-12-24, from the persona check):** Stats opens on the traveller's own country, for people who stay in one, with a map at the top; after adding a city, show what it changed ("Sweden 5 of 21, new region").

**After the MVP, in order of value:** trips (a 4th tab; dates come from trips), routes on the map, sharing with friends, the stats story.

**Product structure and plans:** [`docs/product-structure.md`](docs/product-structure.md) (sections, Stats pages, where each insight lives) and [`docs/plan-fast-start-and-nature-places.md`](docs/plan-fast-start-and-nature-places.md).

**Open:** whether imports keep the dates they find (D71).

## Finished phases

## Phase 2: Add a city (search) ✅
Search bar, saving on the device, dots, visited regions and countries, fly-to, "Added · Undo". See DECISIONS D31–D34.

## Phase 3: Map-first adding + better regions ✅ (agreed 2026-11-14, done 2026-11-15; see D37–D39)
Feedback: the map, not the search bar, should be the main way to add cities, and some countries' regions are the wrong size.

**Region level per country** (new table `data/region-levels.csv`, every row with a reason):
- **United Kingdom:** one level deeper, using the counties people actually say:
  - England: 48 ceremonial counties (Oxfordshire, Kent, Greater London, Greater Manchester, West Yorkshire…);
  - Scotland: 32 council areas;
  - Wales: 22 principal areas;
  - Northern Ireland: 11 districts.

  London is one region ("Greater London"), not 33 boroughs.
- **Slovenia:** one level up, from 212 municipalities to 12 statistical regions.
- **North Macedonia:** 71 municipalities → 8 statistical regions.
- **Malta:** 68 local councils → 6 statistical regions.
- **Serbia:** 2 regions → 29 districts + Belgrade.
- **Everything else stays as it is,** including Azerbaijan's 80.
- **Saved cities move to their new regions automatically,** with nothing lost. The map data gets a new version number.

**Cities on the map:**
- Dots for places: big cities when zoomed out, smaller towns as you zoom in. Names appear as you zoom in; zoomed out, only dots.
- Visited cities' dots stand out in the accent colour.
- A **map control to show or hide the dots** (agreed).
- **Tapping a city** opens a small popup: name, region, and **Add**, or ✓ Visited and **Remove** (agreed; no instant add, to avoid accidental taps).

**Region card:**
- **"Add a city here":** one-tap chips for the region's largest cities, plus a search box limited to that region.
- **Remove (✕)** next to each visited city.

**Not doing:** marking a region visited without a city (strong no from both of us). The city stays the only stored truth.

## Phase 3.1: Map readability ✅ (2026-11-15; D41–D44)
Text hierarchy by size and weight; fewer dots (big cities and your visited cities when zoomed out, villages only at the closest zoom); lakes and major rivers; France's 22 historical regions; "Map display" panel with City dots and Names switches.
