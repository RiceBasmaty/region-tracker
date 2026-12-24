# Product structure: sections and pages

Decided by Dmitry, 2026-12-07 (DECISIONS D66–D68). Shared doc with the diagram: *Utmark — Sections and page hierarchy* ([link](https://claude.ai/artifact/WTFB6tYKKNbwMbSemdzao1)).

## Top-level sections (tabs)

**Map · Stats · Trips · Profile.** Trips is the 4th tab and arrives after the MVP (D49).

| Tab | Role | Address |
|---|---|---|
| Map | Add places and see them fill in. The home screen. | `/` |
| Stats | Look back at the whole collection. | `/stats/…` |
| Trips (after the MVP) | Relive a trip: dates, order, photos. | `/trips`, `/trips/…` |
| Profile | Settings and your data. | `/profile` |

## Stats is a hub, not one page with subpages

Built so far (2026-12-24): Overview, World, Country and Cities. Until continents have their own page, `/stats/europe` opens World at that continent. Share comes to the Country page with the other share images.

Built around four questions a traveller asks:

| Question | Page | Address |
|---|---|---|
| How far have I got? | **Overview** (Stats home) | `/stats` |
| Where exactly have I been? | **Atlas**: World → Continent → Country | `/stats/world`, `/stats/europe`, `/stats/FR` |
| What's remarkable about my travels? | **Records** | `/stats/records` |
| Which cities, precisely? | **Cities** (becomes **Places** when nature places arrive) | `/stats/cities` → `/stats/places` |

The Overview answers the first question by itself, and each of its blocks opens the deeper page. Sharing is not a page: every result has its own Share button (world, continent, country, record).

```
Map /            Stats                      Trips (later)     Profile /profile
  │                └ Overview /stats          └ A trip /trips/…
  │                    ├ Atlas
  │                    │   World /stats/world
  │                    │    └ Continent /stats/europe
  └ region card ──────────────► Country /stats/FR   (region page later: /stats/FR/IDF)
                       ├ Records /stats/records
                       ├ Cities /stats/cities
                       └ Timeline (with Trips)
```

## Journeys behind it

1. **Add and see it fill in.** Map → Map. Stats never gets in the way.
2. **Check my progress.** One glance at the Overview.
3. **Show off.** Share the specific achievement where it's shown.
4. **Explore one place.** Usually from the map's region card ("France →") to the Country page.
5. **Look up or tidy my list.** Cities: search, filter, remove.
6. (After the MVP) **Relive a trip.** Its own tab, because it's a story in time.

## Pages

- **Overview `/stats`:** headline (countries of 193 as the big number; regions, cities, territories); % of Earth's land in visited regions; continents strip; 3–4 record highlights; "Almost there" (countries missing 1–2 regions); recently added (labelled "added", never "visited"); Share. Empty state sends the user to the map.
- **World `/stats/world`:** 193 UN members as squares grouped by continent; switch to a sortable countries table (regions visited of total, %, cities). Territories in their own section (D16).
- **Continent `/stats/<slug>`:** countries visited of total, the continent grid, countries ranked by completeness, a small map, Share.
- **Country `/stats/FR`:** flag, name, continent, regions visited of total, % of land; a drawn map with three layers (Heat, Regions, Satellite); every region with its flag, or its outline where it has none (then the unvisited, closest first, six until "Show all"); the furthest-apart cities; the cities list, largest first; Open on the map; Add a city; Share (later). No dates, no trips. No region pages in the MVP.
- **Records `/stats/records`:** Extremes (N/S/E/W-most, farthest from home), Size (largest and smallest city, country, region), Reach (hemispheres, time zones, farthest pair), Collection (country with most regions, region with most cities). Each card shareable.
- **Cities `/stats/cities`:** the MVP 1 list (search, filter, sort, show on map, remove with Undo), moved off `/stats`; continent filter added.

## Continents

Seven (D68): Africa, Antarctica, Asia, Europe, North America, Oceania, South America. Antarctica has no UN members, so it holds territories only. Slugs: `africa`, `antarctica`, `asia`, `europe`, `north-america`, `oceania`, `south-america`.

## Address rules

- Country pages: the 2-letter code in capitals (`/stats/FR`, `/stats/XK`). Every other Stats page: a lowercase word. They can never collide.
- A later region page fits underneath: `/stats/FR/IDF`.
- Existing `/stats` and `/stats/FR` addresses keep working (D56).

## Where each insight lives

| Insight | Home page | Also on | When |
|---|---|---|---|
| Countries of 193, regions, cities, territories | Overview | Map counter | MVP 3 |
| % of Earth's land in visited regions | Overview | Share image | MVP 3 |
| Progress per continent | Continent | Overview strip | MVP 3 |
| World grid | World | Share image | MVP 3 |
| Countries table | World | | MVP 3 |
| Regions visited of total, per country | Country | Countries table, region card | MVP 3 |
| Visited regions on the country shape | Country | Country share image | MVP 3 |
| Almost-complete countries | Overview | Country | MVP 3 |
| Recently added | Overview | Cities | MVP 3 |
| Extremes, size, reach, collection records | Records | Overview highlights, Country | MVP 3 |
| Full list of places | Cities / Places | Country | built |
| Nature places count and records | Overview, Records and Country (D84) | | after MVP 3 (D85) |
| Timeline, year in places, first visit dates | Timeline | Overview, Trips | after the MVP |
