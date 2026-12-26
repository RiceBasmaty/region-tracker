# Product structure: sections and pages

Decided by Dmitry: a Places tab and a one-page Stats on 2026-12-24 (DECISIONS D88, replacing the Stats hub of D66), seven continents (D68). Why: [Utmark persona check](https://claude.ai/artifact/4KT5jmY8TVfLTsMWr2nvD9).

**Built so far (2026-12-26):** the Places tab with World, the list (labelled Cities) and country pages; Stats as one page with the headline, the newest region, continents, "Almost there", the first five records and a wall of all your regions (D96, D97). Every continent has its own page (D103). Next: country cards on World, share images.

## Top-level sections (tabs)

**Map · Places · Stats · Trips · Profile.** Trips arrives after the MVP (D49), so the MVP has four tabs.

| Tab | Question it answers | Address |
|---|---|---|
| Map | Add places and see them fill in. The home screen. | `/` |
| Places | Where have I been, and what is in it? | `/places/…` |
| Stats | How far have I got, and what is remarkable? | `/stats` |
| Trips (after the MVP) | Relive a trip: dates, order, photos. | `/trips`, `/trips/…` |
| Profile | Settings and your data. | `/profile` |

```
Map /          Places /places              Stats /stats        Trips (later)      Profile /profile
  │              ├ World /places             ├ Headline           └ A trip /trips/…
  │              │   └ Continent             ├ Records
  │              │       /places/europe      ├ Almost there
  └ region card ───────► Country /places/FR  └ Timeline (with Trips)
                 └ List /places/list
```

A region page can come later at `/places/FR/IDF`.

## Journeys behind it

1. **Add and see it fill in.** Map → Map.
2. **Explore one place.** The map's region card ("France →") → Country page.
3. **Look up or tidy my list.** Places → List: search, filter, remove.
4. **Check my progress and records.** Stats, one page.
5. **Show off.** Share the specific achievement where it's shown.
6. (After the MVP) **Relive a trip.**

## Pages

- **World `/places`:** 193 UN members as squares grouped by continent; switch to a sortable countries table (regions visited of total, %, cities). Territories in their own section (D16).
- **Continent `/places/<slug>`:** its map with countries visited of total; regions, cities, % of the land; the countries you've been to and the ones to go, closest first (D103); Share later. Antarctica opens as a territory.
- **Country `/places/FR`:** flag, name, continent, regions visited of total, % of land; the country's drawn map; every region with its cities (unvisited after); Add a city; Show on map; Share. No region pages in the MVP.
- **List `/places/list`:** every saved place with search, filters, sort, show on map, remove with Undo. Nature places join it with a filter (D84).
- **Stats `/stats`:** one page, no inner tabs. Headline (countries of 193; regions, cities, territories); % of Earth's land in visited regions; continents; records; "Almost there"; the newest region (D96); Share. Empty state sends the user to the map.
- **Records (part of Stats):** Extremes (N/S/E/W-most, farthest from home), Size (largest and smallest city, country, region), Reach (hemispheres, time zones, farthest pair), Collection (country with most regions, region with most cities), and "In nature" (D84). Each shareable.

In the backlog (ROADMAP.md): Stats opens on the traveller's own country or the world, whichever fits, with a map at the top.

Totals count only regions that have a city to add (D89). Search also finds regions, countries and islands, which lead to their cities (D90).

## Continents

Seven (D68): Africa, Antarctica, Asia, Europe, North America, Oceania, South America. Antarctica has no UN members, so it holds territories only. Slugs: `africa`, `antarctica`, `asia`, `europe`, `north-america`, `oceania`, `south-america`.

## Address rules

- Country pages: the 2-letter code in capitals (`/places/FR`, `/places/XK`). Every other Places page: a lowercase word. They can never collide.
- Old addresses redirect: `/stats/world` → `/places`, `/stats/europe` → `/places/europe`, `/stats/FR` → `/places/FR`, `/stats/cities` → `/places/list`.

## Where each insight lives

| Insight | Home page | Also on | When |
|---|---|---|---|
| Countries of 193, regions, cities, territories | Stats | Map counter | MVP 3 |
| % of Earth's land in visited regions | Stats | Share image | MVP 3 |
| Progress per continent | Continent | Stats | MVP 3 |
| World grid and countries table | World | Share image | MVP 3 |
| Regions visited of total, per country | Country | Countries table, region card | MVP 3 |
| Visited regions on the country shape | Country | Country share image | MVP 3 |
| Almost-complete countries | Stats | Country | MVP 3 |
| Newest region | Stats | Country | MVP 3 |
| Extremes, size, reach, collection records | Stats | Country | MVP 3 |
| Full list of places | List | Country | built as Cities |
| Nature places count and records | Stats and Country (D84) | | after MVP 3 (D85) |
| Timeline, year in places, first visit dates | Stats | Trips | after the MVP |
