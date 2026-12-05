# Plan: navigation menu (Map · Statistics · Settings) and the statistics page

Status: **proposal, waiting for Dmitry's approval** (2026-12-05). The questions he needs to answer are at the end (section 6). Once approved, the decisions move into `DECISIONS.md` (D45 onward) and the phases into `ROADMAP.md`.

This plan replaces Phase 4 ("Progress and polish") in `ROADMAP.md`. Everything Phase 4 promised is still here, in a new place:

| Phase 4 item | New home |
|---|---|
| "My cities" list (search, sort, delete, undo) | Statistics → Cities |
| Counter "42 cities · 12 countries · 57 regions" | stays on the Map, and links to Statistics |
| Export / import | Settings → Your data |
| About & credits | Settings → About |
| Flags | region card, and the country lists in Statistics |
| Accessibility pass | covers all three sections |

It also brings the stats page forward from "after launch" to before launch. That reverses **D28**, so it needs Dmitry's OK (question 1).

---

## 1. Navigation menu

### What the user sees
Three sections, always reachable in one tap:

| Section | Contents |
|---|---|
| **Map** (start screen) | Everything that exists today: search, map/globe, region card, city popups, map display panel, counter |
| **Statistics** | Overview, countries, a single country's page, timeline, cities list (section 2) |
| **Settings** | Appearance, map defaults, your data, about & credits (section 3) |

**Layout (recommended):**
- **Phone:** a bottom tab bar with 3 icons and labels. It's in thumb reach, and it's the pattern people already know from iOS and Android.
- **Desktop and tablet (≥ 900 px):** a slim left rail with the same 3 icons and labels. It doesn't take height away from the map, and it leaves the top bar to search.

```
Phone                    Desktop
┌──────────────────────┐ ┌────┬─────────────────────────────────────┐
│ [search…] [Map|Globe] │ │ ◉  │ Region Tracker  [search……] [Map|Globe] │
│                      │ │Map │                                     │
│         map          │ │ ▥  │                 map                 │
│                      │ │Stats│                                    │
│ 42 cities · 12 …     │ │ ⚙  │  42 cities · 12 countries · 57 regions │
├───────┬───────┬──────┤ │Set.│                                     │
│  Map  │ Stats │ Set. │ └────┴─────────────────────────────────────┘
└───────┴───────┴──────┘
```

The alternative is a hamburger menu. It's cleaner, but it hides the Statistics page, and making that page visible is the point of this work, so I don't recommend it.

### How it works (technical)
- **Real addresses:** `/`, `/stats`, `/stats/FR`, `/settings`. The back button works, and a link to a country's stats page can be bookmarked or shared. Cloudflare Pages serves the app for any unknown path (SPA fallback), so this needs no server code. A small router (~60 lines, no library) maps addresses to sections.
- **The map is created once and never destroyed.** Switching to Statistics hides it and pauses rendering; switching back is instant and keeps the camera where it was. Re-creating MapLibre would cost about 1 s and re-download tiles.
- **Statistics and Settings load only when opened** (separate code files). The first map frame, measured against the 2 s budget, doesn't grow. Budget: Statistics ≤ 30 KB and Settings ≤ 10 KB, compressed.
- **Links between sections:** a country row in Statistics has "Show on map", which switches to Map and flies to that country. The counter on the map opens Statistics.
- **Accessibility:** a `<nav>` with `aria-current="page"`; focus moves to the new section's heading on every switch; the page title changes (`Statistics · Region Tracker`). Everything works by keyboard.
- **Search bar:** it stays on Map only. On Statistics, an "Add a city" button opens the Map with the search focused, so there's one way to add cities instead of two.

### Settings storage
Settings live in the existing IndexedDB `meta` store under one key, `settings`, with a schema version, the same as visits. Settings that today live in `localStorage` (projection, map display) move there once, automatically. If storage is blocked, the app falls back to defaults in memory and says so, as visits already do.

---

## 2. Statistics and visualisation page

### 2.1 Principles
1. **Everything is derived from the saved cities** (data rule 1). Stats are pure functions in a new `shared/stats.js`, unit-tested like `shared/visits.js`, and nothing new is stored except the optional visit date (2.4).
2. **One idea per visual; numbers first, charts second.** Each chart answers one question in its title ("How much of Europe have I seen?"), not a label like "Europe chart".
3. **Hand-made SVG charts, no chart library.** We need about five chart types. Drawing them ourselves costs ~15 KB instead of 50–200 KB, and they take colours, fonts and dark mode straight from `tokens.css`, so they match the map and restyle in one place.
4. **Calm and accessible:**
   - one accent hue, used in lighter and darker steps for "more";
   - grey for "not visited";
   - meaning is never carried by colour alone: values are always written next to bars;
   - every chart has a table version for screen readers;
   - colour contrast is tested in both themes by the existing token tests.
5. **Fast:** stats are computed from data the app already loads (visits, `countries.json`, `regions.json`) in well under 50 ms for 10,000 cities, and recomputed only when the visit list changes.

### 2.2 Page structure
`/stats` has tabs: **Overview · Countries · Timeline · Cities**. `/stats/<CC>` is the page for a single country.

#### A. Overview: "How much of the world have I seen?"
| Block | Visual | Data |
|---|---|---|
| Headline numbers | 4 big numbers: **cities · countries (of 193) · regions (of ~3,800) · territories** | existing `stats()` |
| World coverage | Two progress bars: % of the 193 UN countries; % of the world's land area, from the visited regions' areas | `regions.json` already has land area |
| By continent | One horizontal bar per continent: countries visited / total, plus the number of regions | needs a continent per country (pipeline, 2.5) |
| Coverage map | A small world map coloured by **% of each country's regions visited** (0 → grey, 1–100 % → accent steps). Tap a country → its page. | see "Coverage mode" below |
| Records | "Northernmost: Tromsø", "Southernmost: …", east, west; "Farthest apart: Lisbon ↔ Tokyo, 11,140 km"; "Hemispheres: N, S, E, W ✓" | city coordinates (already stored) |
| Top countries | The 5 countries with the most regions visited, each with a flag and "7 / 13 regions" bar | `perCountry` |

**Coverage mode** (recommended): instead of a second, static world map, the *real* map gets a second colouring, "% of regions visited per country". On the Overview it appears as a small embedded preview that opens the full map in that mode. One map engine, one set of tiles. A second MapLibre instance would double memory on phones.

#### B. Countries: "Where have I been, and how thoroughly?"
- A table of every visited country (with a toggle to show all 193 + territories): flag, name, continent, **regions visited / total** as a bar, cities, % of land area, date of first visit.
- Sort by any column; filter by continent; search by name.
- Each row opens the country's page.

#### C. Country page `/stats/FR`: "How much of France have I seen?"
- Header: flag, name, "9 of 22 regions · 41 % of the land · 23 cities".
- **Country shape** with its regions filled (visited = accent, others = grey). This is a simple outline drawing, not the interactive map. It loads one small file per country (2.5) and appears instantly. "Open on map" goes to the full map.
- Region list: visited (with their cities) first, then not yet visited, each with a "Add a city here" link (map-first adding, D35).
- Fun lines: biggest city visited, region with the most cities.

#### D. Timeline: "When did I go where?"
This needs a visit date (2.4). Without dates, the tab shows a gentle empty state that explains how to add them.
- **Cities per year**: bars, with new countries that year as a marker.
- **Cumulative countries over time**: a step line, so you can see "the year I hit 30".
- **Year cards:** "2024: 14 cities, 3 new countries (Japan, Korea, Taiwan)".

#### E. Cities (the "My cities" list from Phase 4)
- Search, sort (date added, name, country, visit date), filter by country.
- Delete with Undo; edit the visit date.
- "Show on map" on each row.

### 2.3 Later, after launch (not in this plan)
- A share card: a PNG image of your stats for social media.
- Trips (grouping cities into journeys).
- Achievements ("All 13 regions of Sweden").
- Population of visited cities ("cities home to 48 million people").
- Comparison with friends. This needs accounts (Phase 6).

### 2.4 The one data-model change: an optional visit date
The timeline needs *when you visited*. Today we store only `addedAt` (when you logged it), which isn't the same thing.

- **Proposal:** an optional `visitedOn` field on each city, as precise as the user knows: a year (`2019`), a month (`2019-06`) or a day (`2019-06-14`). It's empty by default; nothing breaks if it's missing.
- **Where it's set:** in the "Added · Undo" toast ("When? 2026 ▾"), in the city popup, and in the Cities list.
- **Cost:** IndexedDB schema v1 → v2 (an additive step, old data untouched). Export/import and future sync carry the field. It's cheap now and expensive after launch, which is why it's a question (question 2).
- **One date per city.** Repeat visits ("Paris in 2015 and 2023") need *trips* and are left for later.

### 2.5 Pipeline additions (small, versioned, tested)
| Addition | Why | Size |
|---|---|---|
| `continent` and `subregion` on every country in `countries.v….json`, from the UN M49 list (public domain) | "By continent" chart and filter | +3 KB |
| Total land area per country (km²) | "% of the land" numbers | already computed for coverage checks; we only need to publish it |
| `shapes/<CC>.json`: each country's regions as simplified SVG paths | Country page drawing | ~5–40 KB per country, loaded only when opened |
| `world-shapes.json`: simplified country outlines (optional, for the Overview preview if the map isn't used) | Fallback for the Overview | ~150 KB |

A data change means a new data version (rule 5). Tests check that every UN country has a continent and that every shape file matches the region list.

---

## 3. Settings page

| Group | Settings |
|---|---|
| **Appearance** | Theme: System / Light / Dark. Units: km / miles. |
| **Map** | Default view: Map / Globe. City dots on/off, names on/off (the same switches as the map's "Map display" panel, kept in sync). Coverage colouring on/off. |
| **Your data** | Export (JSON, plus CSV for spreadsheets). Import (adds cities and skips duplicates; shows "12 added, 3 already saved"). Storage status ("Saved on this device" / "Not saved: private browsing"). Delete all data (confirm by typing the number of cities). |
| **About** | Version and map-data version, licences and attribution (Overture/OSM ODbL, GeoNames CC BY, Natural Earth, Noto fonts, flags), privacy note ("Your cities never leave this device"), link to report a problem. |
| **Account** | Hidden until Phase 6 (sign-in and sync). |

---

## 4. Delivery: proposed phases

Each phase ends with tests, `DECISIONS.md` and `README.md` updates, and a click-through checklist for Dmitry, as in `CLAUDE.md`.

| Phase | Scope | Rough size |
|---|---|---|
| **4.1 Navigation + Settings** | Router, tab bar and rail, map kept alive, Settings page (theme, map defaults, export/import, delete all, about & credits), settings moved into IndexedDB | ~2–3 sessions |
| **4.2 Statistics v1** | `shared/stats.js` + tests; pipeline: continents and areas; Overview (numbers, coverage, continents, records, top countries); Countries table; Cities list; map coverage mode | ~3–4 sessions |
| **4.3 Country pages + Timeline** | Pipeline: shape files; `/stats/<CC>`; optional visit date (schema v2) and Timeline tab | ~3 sessions |
| **4.4 Polish** | Flags, accessibility audit of all sections, performance check of the new pages on a mid-range phone, e2e tests for every route | ~2 sessions |
| 5. Deploy and harden | as in `ROADMAP.md`, plus: SPA fallback for `/stats` and `/settings`, CSP covering the lazy-loaded files | unchanged |

**Tests added:**
- unit: every stat (record cities, continent counts, area %, timeline buckets, partial dates);
- router;
- settings migration;
- schema v1 → v2 migration;
- e2e: navigate all sections by mouse and keyboard, back button, deep link `/stats/FR`, export → import round trip, delete-all + undo window;
- performance: the map's first frame doesn't grow, and Statistics opens in < 300 ms with 1,000 cities.

---

## 5. Risks and how the plan handles them
| Risk | Handling |
|---|---|
| Map bundle grows and the first frame gets slower | Statistics and Settings are separate lazy files; `npm run perf` is checked in every phase |
| Map state is lost when switching sections | The map is never destroyed, only hidden |
| Stats disagree with the map | Both use the same derived data (`deriveVisited`), one source |
| Boundary updates change counts | Stats are derived, so they follow the automatic re-tagging; nothing to migrate |
| Visit dates are tedious to enter | Optional, with year precision; the Timeline explains itself when empty |
| Area % is misleading for countries with huge empty regions | Show both "regions" and "land area" side by side and label each clearly |

---

## 6. Questions for Dmitry
1. **Statistics before launch?** It changes D28 (which put the stats page after launch). I recommend yes: it's the main reason to come back to the app.
2. **Visit dates:** add the optional "when did you visit" (year, month or day)? Without it, there's no Timeline. I recommend yes, before launch.
3. **Menu layout:** bottom tab bar on phones and a left rail on desktop (recommended), or tabs in the top bar?
4. **Cities list:** inside Statistics (recommended, keeps the menu to 3 items) or its own 4th menu item?
5. **Continents:** six (Africa, Asia, Europe, North America, South America, Oceania, recommended) or seven, counting Antarctica?
6. **Which Overview blocks matter most to you?** Numbers, world coverage, continents, coverage map, records, top countries. We can drop or reorder any of them.
7. **Units:** km by default, with miles as an option?
