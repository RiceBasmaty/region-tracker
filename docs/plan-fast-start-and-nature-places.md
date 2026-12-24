# Plan: fast start (importing past travels) and nature places

Proposed 2026-12-07, decided by Dmitry 2026-12-08 (DECISIONS D69–D71). Shared doc with the import-flow diagram: *Utmark — Fast start and places beyond cities* ([link](https://claude.ai/artifact/9C81xTpoM7SYo99ERmy3v2)).

## Goal

A new user gets their first 20–50 places onto the map in under five minutes.

## Fast start (MVP 4)

The first-run screen asks "How do you want to start?" with three cards: **Quick pick**, **Import my history**, **Paste a list**. The map stays one tap away.

| Method | What the user does | Works on | When |
|---|---|---|---|
| Quick pick | Ticks countries, then taps cities from chips (capital and largest first, with search) | Everywhere | MVP 4 |
| Paste a list | Pastes names; each line becomes the top search match, with a picker for ambiguous names | Everywhere | MVP 4 |
| Google Maps Timeline | Exports Timeline from Google Maps (Settings → Personal content → Export Timeline data) and drops the JSON in | Anyone who had Timeline on | MVP 4 |
| Photos from a computer | Drops a folder of photos or a Google Photos Takeout archive | Desktop browsers | MVP 4 |
| Photos on a phone (web) | Picks photos in the phone picker | iPhone only with Options → Location on; Android usually strips location | MVP 4, with a hint |
| Photo library scan | Grants photo access; reads only place and date, on the device | iOS app | with the iOS app |
| Spreadsheet | CSV with names or coordinates | Everywhere | built (D58); extend to names and coordinates |

**Everything runs on the device.** Files are read in the browser and never uploaded: private, free to run, nothing to abuse.

### Why phone photos are limited in a web app (checked 2026-12-07)

- iOS Safari removes GPS from picked photos unless the user taps Options → Location (iOS 17+); camera captures from a page always lose it. [WebKit bug 257534](https://bugs.webkit.org/show_bug.cgi?id=257534)
- Android's photo picker removes location by default; the August 2026 opt-in is for installed apps. [Android Authority](https://androidauthority.com/android-photo-picker-location-sharing-release-3704689)
- Google Photos Picker API downloads keep all Exif except location; the Library API only reaches app-uploaded media since 2025-03-31. [Picker API](https://developers.google.com/photos/picker/guides/media-items), [Google blog](https://developers.googleblog.com/google-photos-picker-api-launch-and-library-api-updates/)
- Files on a computer keep their location.

### Keeping out photos from chats and the internet

1. Only photos with a location (WhatsApp, Telegram and most websites strip it).
2. Only camera photos: camera make/model and original date present (drops screenshots, exports, most downloads).
3. Repeated evidence: 2+ days or 3+ photos at a place = "sure"; a single photo = "unsure".
4. **Review before saving:** places grouped by country with photo count, date range and a thumbnail. Sure places start ticked, unsure unticked; nothing is saved until the user taps Add.

### Matching points to places

Nearest indexed city within ~10 km (runtime point-in-polygon fallback is allowed for non-indexed points, data rule 4). Further away: the nearest nature place if one is close (after nature places ship), otherwise skipped. Imports save places only; whether to keep the dates they find is **undecided** (D71).

```
Quick pick ───────────────────────────────────────────► Saved places
Paste a list ─┐                                            ▲
Timeline file ┼─► Match to a place ─► Review screen ───────┘
Photos ─► Photo checks ─┘
```

## Nature places (built right after Statistics, before accounts; D85)

- **What:** national parks and large protected areas, mountains and volcanoes, lakes, glaciers, waterfalls, canyons, islands without towns, famous natural sites. Only well-known ones (ranked by the number of Wikipedia languages).
- **Model:** a visit gains `kind: 'city' | 'nature'`. Ids: `gn:<geonames id>` for cities, `wd:<Wikidata QID>` for nature places. Identity stays user + place id (D53). Rule 1 reads "the place is the source of truth"; regions and countries stay derived.
- **Region:** each nature place has one anchor point (summit, lake centre, park entrance or visitor centre), placed in a region at build time. It fills that region like a city (D69). A park spanning regions fills only its anchor region.
- **Data:** Wikidata (CC0) for names, type, coordinates, height, fame; park outlines from OSM via Overture (ODbL) where needed. **Not** WDPA (non-commercial licence). Built by the pipeline, versioned with the map data.
- **Search:** same bar, own icon and type label ("Mont Blanc · mountain · Auvergne-Rhône-Alpes, FR"); always ranked below cities.
- **Map:** own markers when zoomed in (peak, leaf…), same tap → Add popup.
- **Stats:** the Cities page becomes Places (`/stats/places`) with a City / Nature filter. A dedicated nature section (count, records such as highest summit) may come later.
- **No free pins:** "I was here" anywhere stays ruled out (D35).

### Technical plan and design (2026-12-24, DECISIONS D82–D84)

Clickable concept: [Utmark nature places](https://claude.ai/artifact/NN7hmXHeAWy987XQ8tarKr). The source is decided (D82); the border question (D83) and the design (D84) wait for Dmitry's review. Where they differ from the list above, the newer text wins: one triangle on the map instead of an icon per type.

Build steps:

1. **List:** a pipeline script reads Wikidata (type, names, number of Wikipedia languages), joins Overture's `base` theme (`land`, `land_use`, `water`) by Wikidata id, adds region ids, and marks places on a country border with their candidate regions. Overrides in a small data file.
2. **Checks:** Yellowstone → `US-WY`, Everest → Nepal and China, the hand-picked famous places all present.
3. **Core:** `kind` on visits; derived regions and statistics count both kinds, cities stay a separate number.
4. **App:** search, markers, Add card, then Places, Records and the country page.

Before step 1:

- **Allow `query.wikidata.org` and `www.wikidata.org`** in the environment's network settings.
- **Keep our own copy of the raw map inputs.** On 2026-12-24 Overture's public storage held only releases 2026-11-18.0 and 2026-12-16.0; our pinned 2026-10-21.0 was gone. A full rebuild from scratch (data rule 5) therefore needs either a saved copy of the inputs or a newer release. The published map files are unaffected.
