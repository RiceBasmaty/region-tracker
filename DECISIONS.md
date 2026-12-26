# Decisions

Newest first within each phase. Format: decision, reason, alternatives considered.

## First feedback on the phone version (2026-12-26)

### D104. Our fonts draw every Latin letter
- **Problem:** both fonts only had Western European letters, so the ė in Klaipėda fell back to a different font in the middle of the name. 432 letters were missing: Baltic, Polish, Czech, Romanian, Turkish, Hungarian, Vietnamese and more.
- **Decision:** two extra font files with those letters, 65 KB together, loaded only when a page shows one of them. Inter's are cut from Inter. Utmark Display's are drawn with the recipe its first letters were made with (Inter Display, weight 760, single-storey a, softened corners): letters present in both have the same width and differ by about 3 % of their area.
- **How:** `pipeline/tools/build_web_fonts.py`; `tests/fonts.test.js` checks that the letters of the place names we ship are covered.
- **Not covered:** a few alternative names in Arabic or Cyrillic use the device's own font.
- **Alternatives:** one larger font file for everyone (a slower first visit for letters many never see).

### D105. The phone's tab bar shows icons only
- **Decision (Dmitry):** no names under the icons. Screen readers still read them.

### D106. Places: codes or flags, visited first, and a search
- **Decision (Dmitry):** a switch shows countries as codes, flags or a table. It opens on codes and remembers the last choice on the device. In each continent the visited countries come first, then the alphabet of what is shown: by code under Codes, by name under Flags. Continents follow the same order.
- **Search:** "Find a country" above the page matches the start of any word, the code, the local name and everyday names (Holland, USA). While you type, the matches replace the page.
- **Rejected by Dmitry:** a list with full names (too cluttered), flags first, a filter for visited countries.

## The phone layout (2026-12-26)

Dmitry approved the clickable phone design on 2026-12-26: same identity and colours, new layout, room for the map. It applies up to 760 px wide (`app/src/ui/screen.js`, `app/src/styles/mobile.css`); wider screens are unchanged.

### D99. One kind of pull-up sheet
- **Decision:** a region, the search, the map options and a region on a country page all open in the same sheet from the bottom. A region opens at half height, so the map stays in view; drag it up to read, down to go back, further down to close. The handle button and Escape do the same without dragging.
- **How:** `app/src/ui/sheet.js`, our own 150 lines. At half height the whole sheet can be pulled; at full height its text scrolls and only its top part drags.
- **Alternatives:** the browser's own `<dialog>` (no half height, and the map behind it can't be used); a library (more code to load for the same result).

### D100. The map fills the screen; the tab bar floats, with a plus beside it
- **Decision:** the map runs to every edge. On it sit only the number of regions, one button for map options (flat or globe, city dots, names, zoom, legend), and, once zoomed in, a button back to the whole world. Map, Places, Stats and Profile are in a floating bar; the round plus next to it opens the search from any page.
- **The search sheet** first suggests the largest city of up to five regions you haven't been to, in the country you are looking at or were last in.
- **Adding from Places or Stats** keeps you on that page. Adding from the map flies there.
- **Credits:** the names of the data sources stay visible on the map; the licences are in the map options and on Profile.
- **Alternatives:** the search box always on the map (takes the best place on the screen for something used now and then).

### D101. Pages on a phone
- **Decision:** a large title that shrinks when you scroll, grouped rows at least 44 px high, and cards that scroll sideways. Places shows your countries as cards by continent, with the grid and table of all 193 below. A country opens with its map on its continent colour and the text on a panel that slides over it; a region of it opens as a sheet.
- **Costs:** the cards draw each country's outline when they come into view, so a long list stays quick.

### D102. The iOS app will follow the same layout
- **Decision:** the phone web layout is the pattern for the later iOS app (D46): the same four tabs, plus, sheets and titles, which all have an iOS counterpart. No iOS work now.
- **Not proven yet:** dragging was tested in Chrome only, not on a real iPhone or in Safari.

## Smoother map and globe (2026-12-26)

### D98. The map draws only what you can see, and never blurs behind it while moving
- **Decision:** the look stays the same, and each frame of a spin or zoom does about half the drawing work on the whole globe and about a third from zoom 3 up (counted in the browser with five saved cities: triangle corners sent to the graphics chip on a phone screen, 7.6 to 3.9 million on the whole globe, 4.6 to 1.5 million at zoom 3, 1.9 to 0.6 million at zoom 5).
- **What was wasted:** the hover, selection and visited-country outlines were drawn for every region and country in every frame, fully transparent. The first two are now switched off as a layer (`line-layer-opacity`) until something is highlighted; the third holds only visited countries (a filter). Thin borders use plain corners instead of round ones.
- **Also:** glass panels don't blur the map while it moves; the map isn't searched for the region under the mouse during a drag; map pieces are prepared by two background helpers instead of one outside Safari.
- **Slow devices:** `app/src/map/smooth.js` measures frames during your own gestures. If a typical one takes over 24 ms, the map is drawn slightly less sharp, and goes back if that didn't help.
- **Not proven yet:** test machines have no graphics card, so the gain in frames per second has to be judged on real phones.
- **Next step if needed:** on the whole globe, most of the remaining work is MapLibre cutting out map tiles again for each data file (regions, countries, water). Combining the three files into one would remove most of it, but needs a new map-data upload.
- **Alternatives:** lower sharpness for everyone (blurrier text on phones that don't need it); a different map library (a rewrite, for no clear gain).

## The latest design system in the app, step 2: Stats (2026-12-26)

### D96. Stats in the new design, with a map of each continent
- **Decision:** the page follows the approved prototype: your countries as one very large number; a card with the region you reached last, in its country pulled apart; six continent cards with your regions on them; "Almost there" and Records side by side; and a dark wall with the true shape of every region you've visited. It has two columns on a computer and one on a phone.
- **Continent colours on Stats:** cards about one country or continent wear that continent's colours (D94 kept them to a continent's or country's own page). The main map, buttons and menus still never do.
- **The newest region** here is always the last one you reached. On the country page it is marked only until the app is opened again (D95).
- **New data:** one small map file per continent (`pipeline/build_continents.py`, about 25 KB each to download), made from the same published borders as the live map. A tiny region (Tokyo, Cairo) is drawn a little heavier, so it can always be seen. Fourteen regions lie outside the pictures: Russia's far east and four remote Pacific territories or atolls. They still count.
- **Speed:** numbers show at once; each drawing loads when you scroll near it, and only for places you've been to.
- **Left out for now:** the share button (with the share images) and landmarks (with nature places). In their place is the share of the world's land.
- **Gone from the page:** "Recently added" (the newest card and the cities list cover it) and "Most regions".
- **Alternatives:** draw the continents from the country files (several MB for a frequent traveller); use the live map for each card (six maps on one page is too heavy for a phone).

### D97. The first five records, and a wider "Almost there"
- **Records:** furthest north, furthest south, the two cities furthest apart, the biggest city, and the region with the most cities. All follow from the saved cities; nothing extra is stored. They appear from the second city.
- **Biggest city** needs populations, which saved cities don't have. The app ships one small list of the 5,861 cities with 100,000 people or more (`pipeline/build_big_cities.py`, 31 KB to download). Without a city that large, the record is left out.
- **Almost there** shows the five countries where you've visited the largest share of regions, instead of only those with one or two regions left, which almost nobody would see. A country needs at least four regions, two of them visited.
- **Alternatives:** save the population with each city (a change to everyone's saved data, and it would go out of date); more records at once (hemispheres, time zones, smallest city), kept for later.

## Launch plan (2026-12-26)

From the [Utmark launch plan](https://claude.ai/artifact/SXvfRk6RmUEjaqhQAAW4jz), which lists what is left and what is still proposed.

### D107. Web first, then the app stores ✅ *Dmitry, 2026-12-26*
- **Decision:** the web version launches first, after a beta. The iPhone and Android apps follow a few weeks later as part of the same launch. This replaces the part of D46 that left store apps until after the MVP.
- **Reason:** a web fix is live in minutes, while a store update can wait for review. Real users also find problems before the app reviewers do.
- **Cost:** people who want a store app wait a few weeks longer.
- **Alternatives:** everything on one day (a store rejection would delay all of it); web only (no store apps planned).
- **Still open:** how the apps are built. The proposal is to wrap this web app, after a test of the globe on a real iPhone.

### D108. Accounts and sync come before nature places ✅ *Dmitry, 2026-12-26*
- **Decision:** nature places are built during the web beta and become the first big update. This replaces D85. Only the `kind` field on a saved place (D69) is added earlier, before sync, so saved data never has to be converted.
- **Reason:** saved cities exist only in the browser, and Safari deletes them after 7 days without a visit unless the site is on the home screen. Only accounts fully fix that. The list of nature places (D86) is ready and loses nothing by waiting.
- **Alternatives:** nature first, as D85 said (both launches move later, and saved cities stay at risk for longer).

## The latest design system in the app, step 1 (2026-12-26)
Dmitry approved the design system file and the clickable prototype on 2026-12-25 and asked to bring them into the app. It goes in steps, each on a preview link first. Step 1 is the colours, the map's shading and the country page.

### D94. Three shades instead of five, and a palette for each continent
- **Decision:** a visited region has one of three shades: 1–2, 3–4 or 5 and more cities. The main map uses three blues, in both themes and at every zoom. The World grid uses the same three for up to a third, two thirds and more of a country's regions.
- **Continent colours** (ground, not visited, three shades, one spark) are for a continent's or country's own page. They are never used on the main map, buttons, menus or forms. The continent's name is always written, because Europe and Oceania look alike to some colour-blind people.
- **Replaces:** the five steps of D73 and D78, the violet night scale, and the single colour of the zoomed-out map (D92). D92 existed because five pale shades couldn't be told apart from afar. The new lightest shade is as strong as the old single colour nearly was (3 to 1 against white land), so it isn't needed.
- **Also:** the chosen option of a switch, and progress bars, are ink instead of paper and blue.
- **How:** `VISIT_STEPS` in `shared/visits.ts`; colours in `tokens.css`; an element with `data-continent` gets that continent's set as `--continent-*`. Contrast is tested for every continent in both themes.
- **Alternatives:** keep one strong colour from afar with three shades up close (the legend would keep changing, and the prototype shows shades everywhere).

### D95. The country page: one big number, three views, and regions that come apart
- **Decision:** the drawn map stands on its continent's colour with one big number: Regions "8 down, 7 to go", Heat "23 cities, most around Oslo", Satellite "67% of the land seen", where regions not visited yet are faded. A button pulls the country apart into its regions, in all three views. Regions move, and never change shape or size.
- **The region reached last** has the continent's spark colour and says "New", until the app is opened again. Nothing extra is stored: it follows from the dates cities were added.
- **The list:** each region shows its own shape in its shade, and opens in place with your cities (a check removes one, with Undo) and the largest others (a plus adds one). This replaces the separate Cities section, the region flags in the list and the "x of y explored" block. A region's flag still shows on the card you get when you pick it.
- **On phones and tablets** the title and the map share one coloured panel, with the switch under your thumb.
- **Left for later:** the share button (with the share images) and the count of landmarks (with nature places).
- **How:** moving is one CSS number (`--apart`), so it costs nothing at rest. Heat and Satellite are cut into one piece per region only while pulled apart.
- **Alternatives:** redrawing with a graphics library (heavier, for the same look); keeping region flags in the list (many regions have none, and a flag stands for a country in the new system).

## Sections after the persona check (2026-12-24)

Asked by Dmitry: a quality check with traveller personas, with an invitation to challenge the sections. Findings: [Utmark persona check](https://claude.ai/artifact/4KT5jmY8TVfLTsMWr2nvD9).

### D88. A Places tab; Stats becomes one page ✅ *Dmitry, 2026-12-24*
- **Decision:** the tabs are Map · Places · Stats · Profile, with Trips joining after the MVP. Places holds World → Continent → Country and the full list of cities. Stats is one page without inner tabs, and Records will be a part of it. This replaces the Stats hub of D66.
- **Reason:** looking up a country or tidying the list is a tool, while enjoying your results is a reward, and they need different designs. Opening France from the map should lead to a place, not into statistics. Nature places fit here without a rename.
- **Names:** "Atlas" goes, because its page was titled "World", which gave one place two names. The list is labelled "Cities" until nature places join it.
- **The region card's country name is now a link** to that country's page.
- **Addresses:** `/places`, `/places/europe`, `/places/FR`, `/places/list`. The old `/stats/…` addresses open the new ones, so shared links keep working.
- **Cost:** pages, addresses and documents move. It is cheapest now, before Continent pages and Records exist and before launch.
- **Alternatives:** keep everything inside Stats (up to five inner tabs once Records and Timeline arrive).

### D89. Regions without a city don't count towards a country ✅ *Dmitry, 2026-12-24*
- **Problem:** 107 of our 3,790 regions have no city in the list, so nobody could fill them in and 25 countries could never be finished (Andorra, Spain, India, Australia, Kenya, Samoa…).
- **Decision:** those regions stay on the map but don't count: not in the total, "Not yet", "Next closest" or "Almost there". The country page says how many are left out. They still count as land in "% of the land". A territory where no region has a city keeps its total.
- **How:** `shared/coverage.ts` adjusts the totals once, when the map data loads, so every screen agrees. The list (`shared/regions-without-cities.json`) is made by `pipeline/build_coverage.py` from the published data; a test fails if it belongs to another map-data version.
- **When nature places arrive:** a region that has a nature place can be filled in, so the script must then look at those too.
- **To fix at the next map-data build:** les Escaldes (Andorra) is filed under Andorra la Vella, because its point lies just across the border. A row in `data/city-overrides.csv` moves it to `AD-08`.
- **Alternatives:** lower the city size limit (still leaves uninhabited islands and nature reserves); let people tick a region by hand (breaks the rule that the city is the source of truth).

### D90. Search also finds regions, countries and islands; only cities are saved ✅ *Dmitry, 2026-12-24*
- **Decision:** the main search also offers regions (Sicily), countries (Maldives) and well-known islands, coasts and areas (Santorini, Cinque Terre, Patagonia). Each says what it is: "Region · Italy", "Island · Greece". Picking one moves the map there and opens a card with its cities to add. It saves nothing by itself, so data rule 1 stays as it is.
- **Santorini** is inside the South Aegean region. Its card lists the island's own towns and says which region they fill in.
- **Order:** a place named exactly like the search comes first (Bali, Goa, Madeira), unless a city of that name has 500,000 people or lies in that place itself (Stockholm, Luxembourg). While you're still typing, places come after the first three cities, so `par` still starts with Paris.
- **How:** regions and countries come from the map data's names. The other areas are a hand-kept list, `app/src/data/areas.json`: name, other spellings, its regions and a box around it. To add one, add a line.
- **Not covered:** Everest, Trolltunga and other sights come with nature places. Scotland, England, Wales and Northern Ireland aren't in the list yet. The home-city search in Profile stays cities only.
- **Alternatives:** saving a region as visited without a city (two kinds of truth, and the numbers drift); a full gazetteer of areas (large, with many unknown names).

### D91. The legend and the credits never overlap ✅ *Dmitry, 2026-12-24*
- **Decision:** with the left bar open, the box at the bottom left shows only the shade legend, since the bar already shows your counts. With the bar folded, the counts come back. Where the legend and the credits don't fit side by side, the legend moves up above the credits. Phones are unchanged.
- **Reason:** the credits covered part of the legend on windows up to 1440 px wide, and the licences require them to stay visible.

### D92. The world view shows visited regions in one strong colour ✅ *Dmitry, 2026-12-24* (replaced by D94)
- **Decision:** zoomed out, every visited region has one strong colour (blue; violet at night) and the city dots shrink to points. Zooming in turns that colour into the five shades by number of cities (D73). The legend follows: "Visited" from afar, the shades up close.
- **The five shades are deeper too**, everywhere they're used: map, legend, region card, Places and the country page. One city was only slightly darker than unvisited land (contrast 1.3 to 1); it's now 1.8 to 1, and 2.4 at night.
- **Reason:** on a globe most regions are a few pixels wide. Five pale shades under black dots hid where you've been. Chosen from [four options side by side](https://claude.ai/artifact/SWynHJ7aym3JouEtbMrpht).
- **How:** colours are in `tokens.css` (`--palette-heat-*`, `--palette-heat-far`); the zoom range is `FAR` in `app/src/map/style.js`. Shade 3 differs a little from the artifact, so that text on it stays readable.
- **Alternatives:** deeper shades alone (dots still hide small regions); deeper shades and smaller dots (Dmitry preferred the clearer world view).

## Statistics, part 2: the country page (2026-12-24)

Asked by Dmitry: a country view opened from the Atlas, like the Norway page in his design example, without visit dates and trips, with region flags instead of coats of arms.

### D80. Every country has its own drawn map, shipped with the app
- **Decision:** the country page shows a drawing (SVG), not a second live map. A script (`pipeline/build_outlines.py`) makes one small file per country, 272 in total, about 1.6 MB compressed for all of them; a visitor downloads only the country they open.
- **Reason:** a drawing opens fast, prints and shares well, and shows only that country. Each one is drawn around its own centre, so Norway or Greenland isn't stretched the way a flat world map stretches it.
- **Where the shapes come from:** our published map tiles, so both maps always agree, and no full map-data rebuild or upload was needed (this replaces the plan in D79). The files live in `app/public/outlines/v<map-data version>/`. A test fails if the map data moves to a new version without new drawings.
- **Far-off islands** are drawn, but don't decide the first zoom; zooming out or dragging reaches them. **Land that belongs to no region** (north-east Greenland) is drawn faintly under the regions.
- **Cost:** 4.7 MB more in the repository per map-data version.
- **Alternatives:** a second MapLibre map (heavier on phones, world stretching); shapes on the data CDN (a manual upload for every fix).
- **Saved copies (2026-12-25):** browsers keep drawings and satellite pictures for a day. A redrawn file used to keep its address, so someone who had opened the first version saw no Satellite button for up to a day. Their addresses now carry a stamp of the content, made at build time, so a new version always gets new files.

### D81. What the country page shows; outlines stand in for missing flags
- **Outline flags (Dmitry):** a region without a flag we may use shows its own outline, black on white, at flag size, in both themes. Before, it showed the country's flag, which made such regions look alike. Tiny islands use their largest island, so there is always something to see. Only the country page does this for now; the map's region card still falls back to the country flag.
- **Contents:** name and flag, continent, land area; regions explored of total; cities, % of the land, the two cities furthest apart; regions (explored, then not yet); cities with remove and Undo. No dates, no trips.
- **"Not yet" is ordered by closeness:** neighbours of visited regions first, then by distance. That replaces the example's separate "next to explore" list. Only the first six show until "Show all", and the rows don't say what they're next to (Dmitry).
- **Cities are listed largest first (Dmitry).** Saved cities don't hold their population, so the page reads it from the map data's small per-region files; a city it can't find there comes last.
- **Picking a region** highlights it on the drawing and names its cities. "Open on the map" goes to the main map; "Add a city" opens the search there.

### D87. The country map has three layers: Heat, Regions, Satellite
- **Decision (Dmitry):** as in his example. The page opens on Regions (Dmitry, after the review with traveller personas; it was Heat before); whichever layer you pick is remembered on the device.
- **Heat** draws rounded areas around your cities, darker where several lie close together. Their edges are drawn curves, not a picture, so they stay crisp at any zoom (2026-12-25; the first version was a small picture that blurred when enlarged). The example measured days spent, which we don't record, so the shade counts **cities nearby**, in the same five steps as the regions (1, 2–3, 4–5, 6–9, 10+). "Nearby" is relative to the country's size on screen, not a fixed distance.
- **Satellite** opens as one still picture, drawn from ESA's sharp imagery (below), or from NASA's Blue Marble (public domain) where ESA has none. One picture per country, made by `pipeline/build_satellite.py` and shipped with the app; it's downloaded only when someone picks Satellite.
- **Blue Marble is now only a fallback** for places without sharp tiles: a pixel is about 500 m, too coarse for anything under 60 km across.
- **Cost:** 27 MB in the repository for the still pictures.
- **Sharp satellite for every country, within free storage (Dmitry, 2026-12-25: "keep it free, sacrifice the quality, but make sure all countries are covered").** Zoom in and the page loads tiles made from ESA's WorldCover composites (Sentinel-2, cloud-free, 2021, CC BY 4.0, credited on the map and in Profile). It replaces the full-sharpness plan he first chose (2026-12-24, Norway at 16 m a pixel), which would have cost $2–3 a month for the world.
  - **Detail follows the country's size:** up to 10,000 km² a pixel is 10 m or finer, up to 100,000 km² 20 m, larger countries 40 m, and Russia, Canada, the US and China 80 m (at 40 m those four alone took 4.2 GB and brought the total to 9.8 GB). That's 6 to 50 times finer than Blue Marble. The files are AVIF, half the size of WebP for the same look; a browser without AVIF keeps the still picture. The first view stays one small picture; tiles load only for what's on screen.
  - **Made by** `pipeline/build_satellite_tiles.py`, run by GitHub (`.github/workflows/satellite-tiles.yml`) for the countries named in `data/satellite-build.json`: free, no server to rent. Nothing is uploaded unless all of it fits the storage limit in that file. One file per country on our own storage, named by its content, listed in `data/satellite-tiles.json`; take a country's line out and it's back to Blue Marble.
  - **Shores are the photographed ones.** Our borders are too coarse for a coast at this zoom, so fjords, straits and 300 m of open sea stay in the picture (narrower waters only, in small countries), and only neighbours and the open sea are cut away. Gaps in ESA's pictures take the colour around them. Region lines fade out when you zoom in close, for the same reason.
  - **Not pictured by ESA:** Antarctica, Tokelau and the US Minor Outlying Islands (they keep Blue Marble), Cocos, Norfolk and Bouvet (no Satellite button), and parts of Micronesia, Kiribati, the Northern Marianas and the far north of Greenland, which show as plain land.
  - **Cost:** about 6.8 GB (7.2 GB with the map data) of the 10 GB that Cloudflare R2 stores for free, so $0 a month. Sharper detail later means a different `GROUND` table and paying for storage.
- **Alternatives:** live satellite tiles from a commercial provider (sharp, but paid, with a key, and it sends users' views to a third party); EOX's ready-made Sentinel-2 mosaics (only the 2016 one is free for commercial use).
- (D82–D86 are the nature places. This entry was briefly numbered D86 too.)

### D93. Slim scroll bars that show only where you point
- **Decision (Dmitry asked, 2026-12-25):** every scrolling panel has a slim scroll bar without a track, in the theme's colour. With a mouse it appears only in the panel you're pointing at or typing in; on touch screens the system's own fading bar stays.
- **Reason:** the wide system bar cut the country page in two. The browser's own scrolling is kept, so keyboard, trackpad and screen readers work as before. The colour is `--color-scrollbar` in `tokens.css`.
- **Alternatives:** hiding it completely (nothing would show that a panel scrolls); a hand-made scroll bar (more code, often breaks accessibility).

## Statistics, part 1: Overview and World (2026-12-24)

Scope chosen by Dmitry on 2026-12-24: publish the redesign, then the first half of MVP 3. Part 2 is Continent pages, the full Country page with its outline, Records, and share images.

### D77. Continents are a table in the shared code, following the UN list
- **Decision:** `shared/continents.ts` lists all 193 UN members and every territory under one of the seven continents (D68). Countries on two continents follow the UN's M49 list: Russia is in Europe; Turkey, Cyprus, Georgia, Armenia, Azerbaijan and Kazakhstan are in Asia; Egypt is in Africa. Central America and the Caribbean are in North America. Territories have their own continent (Greenland: North America, French Guiana: South America).
- **Reason:** one recognised source, so no country is placed by taste. It's a small list that hardly ever changes, so it needs no new map-data version, and a later iOS app uses the same file. A test compares it with our list of UN members.
- **Alternatives:** a pipeline step (a full world rebuild and upload for 272 short values); GeoNames' continents (puts Cyprus in Europe, and mixes sources).

### D78. A country's shade in the world grid = share of its regions visited
- **Decision:** the same five colours as the map, in steps of 20%: 1–20, 21–40, 41–60, 61–80, 81–100% of the country's regions. The page has its own legend ("Regions explored"). A percentage never shows 0% once something is visited, or 100% before every region is.
- **Reason:** on the map the colour means cities in a region (D73). For a whole country, how much of it you've seen is the question people ask, and it's what the table beside it shows.
- **Cost:** countries with one region (such as Monaco) turn fully dark after one city.

### D79. How the first Stats pages work
- **Addresses:** `/stats` is the Overview, `/stats/world` the World page, `/stats/cities` the cities list (moved off `/stats`, as decided in D66). `/stats/europe` already works: it opens World at that continent, until continents have their own page, so shared links stay valid.
- **The tab is called "Atlas"** (D66) and opens on World; continents and countries sit under it.
- **% of Earth's land** = land area of visited regions ÷ all land in our map data, Antarctica included.
- **Almost there** lists countries with one or two regions left, and names them. Countries with fewer than four regions are left out, because one visit there would already count as "almost".
- **Country outlines moved to part 2.** Nothing in part 1 shows them, and they need a full map-data rebuild, so they're built together with the Country page. Land areas were already in the map data.
- **All numbers come from `shared/stats.ts`** and are calculated when a page opens, never stored. With 1,000 cities every page draws in under 300 ms, checked by a browser test.

## Nature places: source and design (2026-12-24)

Asked by Dmitry: add nature landmarks (Everest, Yellowstone), decide the technical source, and explore the design so it adds no clutter to the map or the stats. Clickable concept: [Utmark nature places](https://claude.ai/artifact/NN7hmXHeAWy987XQ8tarKr). Nothing is built in the app yet. D80 and D81 are the country page.

### D82. Nature places come from two open sources, joined by one id
- **Decision:** Wikidata (CC0) decides *which* places are in the list, with their type and names. Overture/OpenStreetMap (ODbL, already used and credited) gives the exact position, summit height and park outline. Overture carries each place's Wikidata id, so the two join without guessing by name. The pipeline builds the list once per map-data version, like the city list.
- **Keeping it to well-known places:** a place gets in by the number of Wikipedia languages that describe it. The cut-off is set when the list is built.
- **Tested (Overture 2026-12-16.0):** of 176 hand-picked famous places, 160 (91%) were found with the right type and a Wikidata id. The misses include Victoria Falls, Kilimanjaro, Glacier National Park and the Great Barrier Reef; some are only name mismatches. A small override file, like the one for regions, covers what stays missing.
- **Not tested yet:** the fame ranking itself. Wikidata was blocked by the network settings where this was researched, so that host must be allowed before the build.
- **Alternatives:** no ready-made library fits. WDPA, the official park database, forbids redistribution and restricts commercial use ([terms](https://www.protectedplanet.net/en/legal)), and has no mountains. Overture alone can't tell famous from obscure: an embassy garden has more translated names (82) than Yellowstone (12).

### D83. A place on a country border asks which side you were on ✅ *Dmitry, 2026-12-24*
- **Decision:** for places such as Everest, Mont Blanc, Niagara and Iguazu, the Add card asks "Which side were you on?" and fills that side's region. The choices are worked out at build time.
- **Reason:** with one fixed point (D69), Everest lands about 0.6 km inside China, so someone who trekked in Nepal would get China.
- **Cost:** one extra tap, only on these places. No data-model change: a visit already stores its region. A park spread over regions of one country still fills only its main region.

### D84. How nature appears without clutter ✅ *Dmitry, 2026-12-24*
- **Map:** one new shape and no new colour. A city is a dot, any nature place is a triangle. Your own places take priority; at world zoom, a triangle that would sit on another mark waits until you zoom in. Suggestions are hollow, appear only when zoomed in, the most famous first, only where there is free space, and can be switched off.
- **Type icons** (mountain, tree, water, snowflake, stones) appear only in search, lists and cards.
- **Shade:** a region's colour counts places, cities plus nature. This extends D73.
- **Search:** cities first, nature below a line, with up to three rows kept for it.
- **Stats:** no new tab. Overview gets a nature count once you have one, and a "Highest place" highlight; Records gets an "In nature" group; Cities becomes Places with a filter (D69). The number called "cities" never includes nature.
- **Country page:** a Nature list, placed above Cities where you have more nature places than cities (Iceland), plus well-known places to add in one tap.
- **Alternatives:** a separate icon per type on the map (five new shapes to learn, noisy next to cities); a Nature tab in Stats (empty for many people, splits one trip over two pages).

### D85. Nature places are built right after Statistics, before accounts ✅ *Dmitry, 2026-12-24* (replaced by D108)
- **Decision:** the feature moves from "after launch" (D69) to straight after MVP 3 is finished, as its own phase, "Nature places". The `kind` field on visits comes with it, so it is still in place before sync.
- **Reason:** Records, Places and the country page are being built now, so they're designed once for both kinds of place.
- **Cost:** accounts, sync and launch move back by the time this phase takes.
- **Alternative:** launch with cities only and add nature as the first big update.

### D86. The list of nature places: broad, from a saved snapshot, shipped with the app
- **Broad (Dmitry, 2026-12-24: "explore if it can be expanded"):** about 11,200 places instead of a few hundred famous ones. Clutter doesn't grow with it: the map only suggests places when zoomed in, most famous first, where there's room (D84).
- **What gets in:** each type has its own bar, counted in Wikimedia sites with a page about the place: 3 for national parks (nearly all of them), 5 for waterfalls and canyons, 12 for mountains, 15 for lakes. One bar for everything would give either few waterfalls or 1,500 peaks in Switzerland. Countries that would have fewer than 10 places get their next best ones.
- **Left out:** the Sahara (one point can't stand for eleven countries), mountain ranges such as the Alps, for the same reason, and islands, which mostly have towns (Stromboli, Surtsey and K'gari are in as exceptions).
- **A committed snapshot** (`data/nature/wikidata.csv`): Wikidata changes every minute and has no releases, so the saved file is the pin. Any build gives the same list, and a refresh is a reviewable change. Exceptions go in `data/nature-overrides.csv`, each with a reason.
- **Clean-up:** Wikidata also files towns, seas, ports and temples as bays, valleys or reserves. `data/nature/not-nature.csv` lists the types to leave out. Some borderline entries will remain; the overrides file is where to remove them.
- **Check:** 175 of the 176 hand-picked famous places are in the list (the missing one, Lyngstindan, is a group of peaks).
- **Position and height come from Wikidata too** (changes D82). I compared them with OpenStreetMap for 13,000 peaks: half are within 40 m, 95% within 1.7 km, and heights agree within 14 m for nine out of ten. So Overture's nature files (several GB, deleted after about two months) aren't needed.
- **Borders:** a place is offered for each country Wikidata lists, if that country's nearest region is within 3 km of a summit or waterfall, or further for big lakes and parks. About 590 places ask. A summit in disputed land counts only for that territory (D8).
- **Shipped with the app**, like the country drawings (D80), so no manual upload: one file for the map, one with other spellings, loaded only when someone searches (303 KB and 465 KB compressed).
- **Alternatives:** up to about 19,000 places (mostly minor peaks and small lakes); asking Wikidata live from the browser (slow, limited, and a second service that can fail).

## Design glow-up: the Utmark design system (2026-12-08)

Asked by Dmitry: "a design glow-up before statistics": migrate the app to the Utmark design system and UI example, adjust the map, rename the app to Utmark. The example's sections and content (Countries, a Norway page, trips) were only an illustration; the app keeps Map · Stats · Profile.

### D72. The app uses the Utmark design system, ported to our own code
- **Decision:** the design system's colours (chalk light, night dark), type (Utmark Display for titles, Inter for text, Geist Mono for figures), spacing, radii, motion, icons and shell are now the app's. The page is the design system's AppShell: a left bar on the "ground" colour that folds to a 76px rail (the `[` key or "Fold menu", remembered on the device), the view on one paper sheet with 22px corners, and a bottom tab bar under 760px (the design system's breakpoint; it was 640px). Map controls are glass (paper at 88%, blurred, hairline edge): search and Map/Globe top left, zoom and map display top right, your counts and the shade legend bottom left.
- **How:** the design system ships React components. We **didn't** add React: its CSS rules, tokens, icons and logo were copied into our existing files (`tokens.css`, `components.css`, `app.css`, `ui/icons.js`, `public/icons/`). The token test rules from D34 still hold (roles use the palette, contrast checked in both themes, no raw values in components).
- **Voice:** sentence case everywhere, no uppercase or letter-spaced labels (the old card had small caps above the title), no exclamation marks, no emoji.
- **Reason:** React would add about 45 KB to every visit for no visible gain; the app is small and already organised around tokens, so the port changed values and layout, not behaviour.
- **Fonts are self-hosted** (`app/public/fonts/web`, SIL Open Font License): no font service sees our users, and they're cached with the app. They cover Latin; other alphabets use the device's sans-serif.
- **Kept from before:** all features, addresses, keyboard use and screen-reader labels; `region-tracker` storage and data file names (D65); the export format id, so old exports still import.
- **Not taken from the example (yet):** hillshade (needs an elevation-tile host and its licence check; candidates for MVP 6), a "locate me" button (needs location permission, which our security headers switch off; it would only centre the map), the Heat/Regions layer switch (we have one layer, see D73).
- **Alternatives:** use the React bundle as is (bigger, a second way of building screens); restyle only colours (wouldn't match the design's layout and shell).

### D73. A region's shade = how many of your cities are in it ✅ *Dmitry, 2026-12-08*
- **Decision:** visited regions are filled with the design system's five-step blue scale (night: indigo to peach) by the number of saved cities in them: **1, 2–3, 4–5, 6–9, 10+**. A legend "Cities in region" sits on the map; the region card's dot shows the same shade.
- **Why it differs from the design system:** there, colour means *days spent*. We don't store visit dates in the MVP (D50, D71), so the scale counts cities instead. If Trips with dates arrive, the same steps can switch to days.
- **How:** the step is a number computed in `shared/visits.ts` (`heatStep`, `regionHeat`), tested, and given to the map as feature-state `heat` 1–5; regions stay derived from cities (data rule 1). Explored-region borders are ink at 35%, visited-country borders ink at 60%, hover and selection are ink outlines.
- **Alternatives:** one colour for every visited region (what we had; simpler but says less); shading countries by share of regions explored (that's a Stats question, MVP 3).

### D74. Map labels in Inter; the map follows the Utmark map spec
- **Decision:** map glyphs are now Inter Regular, Medium and SemiBold (built by `pipeline/tools/build_fonts.py` from `@fontsource/inter@5.3.1`, OFL) with Latin, Latin Extended, Cyrillic, Greek and Vietnamese. Noto Sans was removed. Land is white (night: charcoal) on a pale sea, borders quiet grey, your city dots ink with a white ring, other cities hollow rings, the globe floats on paper with a thin mist rim.
- **Two small departures, for readability:** the globe's rim is half as strong as in the design file (land near the edge faded away); visited-country borders are a little thinner than the spec (0.8/1.2/1.8 px instead of 0.9/1.6/2.2), because country outlines include coasts and Norway's fjords turned into a scribble.
- **Reason:** the design system says "Inter for every label"; the design's own file only covers Latin, which would drop letters in Polish, Czech, Greek and Cyrillic names, so we build the glyphs from the full Inter.

### D75. Logo: mark A, the carved cloudberry ✅ *Dmitry, 2026-12-08*
- The single-ink cloudberry (mark A) and the lowercase "utmark" wordmark sit at the top of the left bar; they follow the text colour, so they work in both themes. The browser tab icon is the design system's app icon (paper mark on an ink tile).

### D76. The design glow-up comes before Statistics ✅ *Dmitry, 2026-12-08*
- MVP 5 (design) moved ahead of MVP 3 (Statistics), so Stats is built once, in the final look. The rename to Utmark (D65) is done in the app; the domain, the Pages project name and the installable-app name follow when the domain is chosen.

## Product structure, fast start and nature places (2026-12-07 / 08)

Proposed in this project's planning thread; full write-ups in [`docs/product-structure.md`](docs/product-structure.md) and [`docs/plan-fast-start-and-nature-places.md`](docs/plan-fast-start-and-nature-places.md).

### D66. Stats is a hub: Overview, Atlas, Records, Cities ✅ *Dmitry, 2026-12-07*
- **Decision:** tabs stay Map · Stats · Profile, with Trips as the 4th tab after the MVP. The tab keeps the name "Stats". Inside it, `/stats` is an **Overview** (headline, continents strip, record highlights, almost-complete countries, recently added, Share) that leads to the **Atlas** (`/stats/world` → `/stats/<continent>` → `/stats/FR`, label "Atlas"), **Records** (`/stats/records`) and **Cities** (`/stats/cities`, moved off `/stats`). Sharing is a button on each result, not a page.
- **Addresses:** country codes in capitals, every other Stats page a lowercase word, so they never collide; a region page can later sit at `/stats/FR/IDF`. `/stats` and `/stats/FR` keep working (D56).
- **Reason:** each page answers one question a traveller asks (how far, where exactly, what's remarkable, which cities), instead of one long page with subpages. The map's region card links straight to the Country page, the most common way in.
- **Alternatives:** one Stats page with tabs (everything competes for the first screen); a separate Share page (people share a specific achievement, so the button belongs on it).

### D67. Continent pages and Records are part of MVP 3 ✅ *Dmitry, 2026-12-07*
- Adds to D50's scope. Both use only data MVP 3 already adds to the pipeline (continents, land areas, country shapes) plus city population and coordinates.

### D68. Seven continents ✅ *Dmitry, 2026-12-07*
- Africa, Antarctica, Asia, Europe, North America, Oceania, South America. Antarctica has no UN members, so it holds territories only. Slugs: `africa`, `antarctica`, `asia`, `europe`, `north-america`, `oceania`, `south-america`.

### D69. Nature places are a second kind of saved place ✅ *Dmitry, 2026-12-08*
- **Decision:** parks, mountains, lakes, glaciers, waterfalls and other well-known natural sites can be saved like cities and **fill their region**. They have their own icon on the map and in search, and always rank **below cities** in search. A Stats section for them may come later.
- **Model:** a visit gains `kind: 'city' | 'nature'`; nature ids are `wd:<Wikidata QID>` next to `gn:<GeoNames id>`. Identity stays user + place id (D53). Data rule 1 becomes "the place (city or nature place) is the source of truth"; regions and countries stay derived. Each nature place has one anchor point, placed in a region at build time (rule 4).
- **Timing:** the `kind` field goes into the data model and the database **before sync goes live in MVP 4**, so no saved data ever needs converting. The catalogue, search, map markers and Places in Stats come right after launch.
- **Data:** Wikidata (CC0) for the catalogue; outlines from OSM via Overture (ODbL) where needed. Not the World Database on Protected Areas (non-commercial licence).
- **Still ruled out:** a free "I was here" pin (D35).

### D70. Fast start: four import routes in MVP 4, all on the device ✅ *Dmitry, 2026-12-08*
- **Decision:** a first-run screen offers Quick pick (countries, then city chips), Paste a list, Google Maps Timeline file, and photos from a computer (folder or Google Photos Takeout). Phone photo-library scanning comes with the iOS app. Every import except Quick pick ends in a review screen; nothing is saved until the user taps Add.
- **Photos from chats and the internet** are kept out by four checks: has a location, taken by a camera (make/model and original date), repeated evidence (2+ days or 3+ photos = sure), and the review screen (unsure places start unticked).
- **Reason:** websites can't reliably read photo locations on phones (checked 2026-12-07): iOS Safari strips GPS unless the user enables it in the picker, Android's picker strips it by default, and Google Photos' picker API removes it. Files on a computer keep it.
- **Privacy and cost:** files are read in the browser and never uploaded.

### D71. Import dates: undecided
- **Open (Dmitry, 2026-12-08):** whether imports keep the dates they find (for Trips later). Most people just want to track regions, and dates could make importing slower. Until decided, imports save places only and D50 stands.

## Name (2026-12-06)

### D65. The product is called Utmark
- **Decision (Dmitry):** the product's name is **Utmark** (replaces the working name "Regions", D45).
- **Rename plan:** done in one step once the domain is chosen. It covers the app's visible name, page titles, the installable-app name and icon text, the About text, README and docs, and the Pages project and custom domain. The map-data host stays a technical address and can move later without users noticing.
- **Kept on purpose:** the browser storage name `region-tracker` (renaming it would strand saved cities), and region keys and data file names (they describe the data, not the brand).
- **Before launch (as advised 2026-12-05):** clearance by a trademark lawyer and an EUIPO filing in classes 9, 42 and 39.

## MVP phase 2: flags (2026-12-06)

### D64. Flags: one shape, two sources, every file cleaned and credited (2026-12-06)
- **Country and territory flags:** the flag-icons set, version 7.6.0 (MIT licence). The pipeline downloads it once and checks its published checksum, so a tampered copy is refused. Every UN member has its flag. `data/flag-overrides.csv` maps the few territories that use another country's flag (e.g. Jan Mayen uses Norway's), each with a reason.
- **Disputed areas (decided by Dmitry):** areas without an agreed flag in the set show a neutral grey placeholder. Kosovo and Taiwan keep their own flags.
- **Region flags:** these come from Wikidata's "flag image" (P41), matched by the region's ISO code. Where there's no code (UK counties, France's historical regions), they're matched by exact name within the same country, among administrative areas only. When several places share a name, the flag is used only if they all have the same one, or if exactly one of them is a state or province. Otherwise the region shows its country's flag rather than risk a town's. A region without a usable flag also shows its country's flag.
- **Licences (decided by Dmitry):** SVG files only, under public domain, CC0, CC BY or CC BY-SA. Author, licence and source page of each file are recorded, and Profile → Credits lists them all. Using CC BY-SA files doesn't change the licence of our app: the flags are shown as separate images, not merged into our own work.
- **Safety:** an SVG can contain scripts and links. `pipeline/flagsvg.py` keeps only an allowlist of drawing elements, text and attributes in the SVG namespace; editor data is dropped. It refuses any file with scripts, event handlers, animation, embedded images or HTML, or a reference to anything outside the file. A `<style>` block is allowed only as plain CSS (no @-rules, escapes or outside `url()`). The only DOCTYPE accepted is Illustrator's, whose text entities are expanded by hand, so entity tricks can't work. Links are unwrapped: the drawing stays, the link goes. Coordinates are rounded to 5 significant figures. Files still over 250 KB are refused (mostly detailed US state seals). A refused region flag falls back to the country flag, and `build/flags.report.json` lists it.
- **Shape in the app:** the 4:3 box is filled (wide flags lose a little at the edges). Square and upright flags (Swiss cantons, Liechtenstein's banners) are shown whole on the neutral background, so their emblem isn't cut away.
- **Result (map data 2026-10.4):** every UN member and 253 of 272 places have their own flag; 19 disputed areas show the placeholder. 1,141 of 3,790 regions (30%) have their own flag. That's below the 60–80% guessed in D30: many region types simply have no flag (Chinese and Indian provinces, many districts), and 129 files were refused (96 too big, 19 with embedded pictures). Every other region shows its country's flag. A visual check of 117 cleaned flags next to their originals showed no differences.
- **Matching by name** only for regions without an ISO code (UK counties, France's historical regions). A region with a code but no flag in Wikidata has no flag: matching its name would find the town of the same name (found while checking: Bulgarian provinces got their capital's flag). Files named as a coat of arms, seal or logo are refused unless the name also says "flag".
- **Reviewable and repeatable:** Wikidata changes daily, so the choice is made once and kept. `fetch_region_flags.py --lookup` asks Wikidata and Commons (four bulk queries, about 10 minutes, instead of one per country, which took 90). It checks the licences and writes the result to **`data/region-flags.json`** in git: per region, the file, its author, licence, source page and how it was matched. Any change to a flag shows up in a review.
- **Files on our own CDN:** Wikimedia blocks bulk downloads from shared cloud addresses, our build container's included. So a GitHub workflow ("Region flags") downloads the chosen files at one a second and packs them into one archive. The archive's name contains its checksum, and it's stored on data.regions.cc next to the test dataset. Builds unpack that archive after checking its checksum, so they never depend on Wikimedia being up, and every rebuild gives the same flags.
- **Shape (decided by Dmitry):** a 4:3 rectangle with soft corners and a hairline edge, so white flags stay visible on a white card. Sizes and colours are tokens (`--flag-*`).
- **Delivery:** one SVG per flag at `data.regions.cc/v<version>/flags/<CODE>.svg`, cached for a year like all map data. They load only when a card opens and are typically 1–5 KB each.
- **Alternatives:** emoji flags (shown as letters on Windows, and there are no region flags); PNG files (blurry when zoomed, larger); linking straight to Wikimedia (slower, and their files can change or disappear under us).

## MVP phase 1: foundations (started 2026-12-05)

### D54. `shared/` is TypeScript, run directly with no build step
- **Decision:** `shared/` (types, visits, search, normalize, profile) is written in TypeScript. Only "erasable" syntax is allowed (type annotations, no enums or namespaces), so Node 22 and Vite run the `.ts` files as they are. `npm run typecheck` checks them (`tsc`, strict mode). One file, `shared/types.ts`, defines the shapes every platform uses: `Visit`, `Profile`, `CityRef`, `Suggestion`.
- **Reason:** the web app, the tests, the database (phase 4) and a later iOS app must agree on one shape of a saved city. Types catch a mismatch before it ships. Skipping a build step keeps the tests and the pipeline's parity check exactly as simple as before.
- **Alternatives:** JSDoc comments checked by `tsc` (no new file type, but clumsier to read); full TypeScript with a compile step (more tooling for no gain here). The app's own files stay JavaScript for now and can move over gradually.
- **Updates D1:** shared code is no longer plain JavaScript; it still has zero runtime dependencies.

### D63. A small test dataset: 11 countries, rebuilt and checked by CI (2026-12-06)
- **What:** the pipeline's real inputs cut down to France, the UK, Sweden, Slovenia, North Macedonia, Malta, Serbia, Switzerland, Vatican City, Iceland and Luxembourg (`data/sample.json`). Between them they exercise every rule the data checks test: France's historical regions, UK counties, the statistical regions, Serbian districts, cities next to a border, an island country and a country without regions.
- **How:** `pipeline/make_sample.py` cuts the sample from a full download into one archive (94 MB) whose name contains its checksum. It's stored on the CDN under `fixtures/`, and the pipeline checks that checksum before using it. `pipeline/run_all.sh --sample` builds from it in about a minute, into `build-sample/` and `dist-sample/`, so it can never mix with a real build.
- **Tests in sample mode:** city and region checks run for the sample's countries; the two checks that need the whole world (city count, 193 UN members) are skipped. The full build still runs all of them.
- **CI:** a second workflow ("Map data") runs the sample build and every data check when the pipeline, its tables or the shared name normaliser change. The full world build stays a manual step (20 minutes, 5 GB) before `npm run upload:data`.
- **Alternatives:** committing the sample to git (94 MB would bloat every clone forever); running the full pipeline in CI (5 GB download and 20 minutes on every change); hand-made fake data (wouldn't catch real-world surprises in Overture's boundaries).

### D62. Three style layers: tokens, shared components, screens (2026-12-06)
- **`tokens.css`** holds every value: colours, type, spacing, radii, control sizes, layers, layout widths, motion. **`components.css`** holds the shared parts (button, icon button, chip, field, switch, segmented control/tabs, card and bottom sheet, panel, tile, list row, empty state, notice, toast). **`app.css`** only places things on each screen.
- **Enforced by a test** (`tests/styles.test.js`): components and screens may not contain a colour, a pixel size, a duration or an easing curve, and every token they use must exist. The only exceptions are breakpoints (CSS can't use variables in `@media`) and the standard 1-pixel "visually hidden" pattern.
- **Why:** phase 5 applies Dmitry's design system by editing `tokens.css` (and, where a component's shape changes, `components.css`). Nothing on a screen can drift from it.
- **Small visual changes from the clean-up:** buttons 34 → 36 px, small buttons 30 → 32 px, the rail logo 44 → 40 px. All targets stay well above the 24 px accessibility minimum.
- **Alternative:** a CSS framework (Tailwind and similar). It adds a build step and puts styling into the HTML; our token files are smaller and easier for a designer to read.

### D61. Map data is cached at Cloudflare's edge; search speed is budgeted without the network (2026-12-05)
- **Edge cache:** by default Cloudflare only caches images, scripts and similar files, not `.json` or `.pmtiles`. A cache rule on `data.regions.cc` now caches every data file at the edge, for as long as its own headers say (a year; the files never change, D59). "Tiered cache" is on too: edge servers ask a regional Cloudflare server before going back to the storage bucket. A searched shard or a map tile is then usually served from a city near the user, the bucket sees a small fraction of the traffic, and a traffic spike hits Cloudflare's cache rather than our storage.
- **Search budget (< 100 ms):** measured from keystroke to suggestions on screen once the small index file for that prefix is loaded. The first keystroke of a new prefix also waits for one file of a few KB from the nearest edge (typically 20–60 ms when cached). Found when the browser tests first ran on GitHub's US machines against the European bucket: 283 ms with nothing cached.
- **Later, if needed:** prefetching the next likely index file while the user types.

### D59. Map data on R2 at data.regions.cc, uploaded by one re-runnable command (2026-12-05)
- **Where:** an R2 bucket `regions-data` in Western Europe, served at `https://data.regions.cc/v<version>/…` through Cloudflare's CDN. Every file is cached for a year as "immutable": the version is in the folder name, so a file at an address never changes (rule 5). A new data version is a new folder; old versions stay until no app version points at them.
- **Upload:** `npm run upload:data` (`scripts/upload-data.mjs`). It checks every file against the pipeline's manifest first, skips files already in the bucket with the same checksum, uploads 24 at a time with retries, and writes `manifest.json` last, only after a listing confirms everything else is there. Re-running after a failure sends only what's missing.
- **Why R2's S3 interface and not the Cloudflare API:** the API allows about 4 requests a second, which is 2 hours for 28,000 files; the S3 interface did it in minutes. The script signs requests itself (60 lines, tested against AWS's official test vector) instead of adding the 3 MB AWS SDK.
- **Credentials:** an R2 key pair, or a Cloudflare API token that the script exchanges for keys that last 2 hours and can only write this version's folder.
- **Cross-origin access:** read-only (GET, HEAD) from any site. The data is public and holds no user information; this lets previews and local development use it.
- **Alternatives:** serving data from Pages (limit of 20,000 files, and 25 MB per file; the region tiles are 44 MB); a Worker in front of R2 (more code, not needed until we need per-request logic such as rate limits).

### D60. GitHub Actions checks every push, then deploys it to Cloudflare Pages (2026-12-05)
- **Pipeline:** unit tests, type check and build → the browser tests (38 checks in real Chromium, against the uploaded map data) → deploy. A deploy happens only when everything passed.
- **Addresses:** `main` is production (`regions-1fu.pages.dev`; `regions.cc` points there at launch). Every other branch gets its own preview address, `<branch>.regions-1fu.pages.dev`; Cloudflare marks previews "noindex" so search engines skip them.
- **Why Actions and not Cloudflare's own Git builds:** the tests decide whether something ships, and test screenshots are kept for two weeks for troubleshooting. Deploying straight from this coding environment isn't possible: its security proxy replaces the one-time upload pass Pages uses.
- **Response headers** (`app/public/_headers`): no framing, no MIME sniffing, HTTPS only, camera/microphone/location off, a year's cache for content-hashed files. The full Content-Security-Policy comes with sign-in (MVP 4).
- **Pinned tools:** Playwright and Wrangler are exact versions in `package.json`, so CI and local runs behave the same.
- **Not yet:** pipeline tests in CI (they need the small test dataset, still to do); previews are public but unlisted (Cloudflare Access could make them private if needed).

### D56. Navigation: real addresses, the map stays loaded, screens load on first visit
- **Addresses:** `/` Map, `/stats`, `/stats/FR`, `/profile`, handled by a ~60-line router (`app/src/router.js`, no library). Unknown addresses go to the map. The app is now built with an absolute base path (`/`), so `/stats/FR` still finds its scripts and fonts. Cloudflare Pages serves `index.html` for any address by default.
- **Layout:** a left rail on screens wider than 640 px, a bottom tab bar on phones. The rail carries the logo; on phones it stays in the top bar.
- **The map is created once and never rebuilt.** Other screens cover it, and its controls are made inert (unreachable by keyboard and screen readers) while hidden. Going back is instant and keeps the camera where it was.
- **Stats and Profile load only when first opened** (separate files, about 2 KB and 4 KB compressed), so the map's first frame doesn't get slower.
- **Saved cities open without the map:** on Stats and Profile straight away, and on the map at the latest after 4 s, even if the map can't load (offline, tiles failing).
- **Accessibility:** the current section is marked for screen readers (`aria-current`), focus moves to the new screen's heading, and the page title names the screen.

### D57. Stats in MVP phase 1 is the counts and the cities list; the counter opens it
- **Stats (phase 1):** count tiles (cities, countries of 193, regions, territories) and the full cities list: search, filter by country, sort (recent, first added, name, country), show on map, remove with Undo. `/stats/FR` shows one country's cities and "regions visited of total". Phase 3 adds the world grid, countries table, country pages and share image around it.
- **Counter on the map:** "12 cities · 3 countries · 8 regions", a link to Stats; hidden while there are no cities and while a region card is open.
- **Before the region names load**, every country counts as a country, never as a territory, so the numbers are never misleading.

### D58. Export and import: our own JSON and a spreadsheet CSV, checked like untrusted input
- **Export:** JSON (complete, can be imported back, includes the map-data version and the profile) and CSV for Google Sheets or Excel (readable region and country names). Removed cities are not exported.
- **Import** accepts either file. Every row is checked (city id format, coordinates in range, codes, name length); bad rows are skipped and counted, never half-imported. Files over 10 MB or 50,000 cities are refused. Cities already saved are skipped, so importing twice changes nothing. A file made with other map data has its regions re-checked against today's index. Import never changes the profile.
- **Spreadsheet safety:** a CSV cell starting with `=`, `+`, `-` or `@` gets a leading `'`, so a spreadsheet never runs a city name as a formula. The import removes it again.

### D55. Browser storage v2: removed cities are kept, re-tagging is silent, the profile is stored
- **Schema v2** (`app/src/data/storage.js`): every visit gains `source` (search, map, import; `unknown` for cities saved before), `updatedAt` and `deletedAt`. The upgrade runs inside the browser's upgrade transaction, so if anything fails the old data stays exactly as it was. It is tested against a real v1 database (fake-indexeddb in Node, and once in Chromium).
- **Removing a city** keeps its record with `deletedAt` set, so other devices will learn about the removal (D53). Undo clears it and keeps the original `addedAt`. Adding the city again later revives the same record. Removed records are a few hundred bytes each; they'll be cleaned up once sync confirms the server has them (phase 4).
- **Re-tagging** after a map-data update changes the region but not `updatedAt`.
- **Profile** (`theme`, `units`, `homeCityId`) is stored under `meta.profile` and validated on every read, so a bad value can't break the app. A copy of the theme is kept in the browser's simple storage, so the next visit paints the right theme before the map draws (no light-to-dark flash).
- **Map view settings stay per device:** map or globe, city dots and names are about the screen in front of you, so they stay in the browser's simple storage and won't sync.

## MVP plan (2026-12-05)

Dmitry wrote the MVP plan in the shared doc *Regions — MVP North Star* (with a Tasks tab). It replaces the earlier Phase 4–6 plan and the proposal in `docs/plan-navigation-and-statistics.md`, which is removed (it stays in git history). D45–D52 are Dmitry's decisions; D53 is a technical decision taken from the plan review.

### D45. The product is called Regions
- **Decision (Dmitry):** the name users see is **Regions**. The repository is `region-tracker` (renamed from the misspelt `regoin-tracker`).
- **Kept on purpose:** internal names stay `region-tracker`: the browser storage name, the tab-sync channel, the `regionTracker` console helper, and the name inside the map-tile files.
- **Reason:** renaming the browser storage would make every saved city disappear. Users never see the other names, and changing the tile name would change the map data for no gain.

### D46. The MVP is an installable web app (PWA); no iOS app yet (store apps: replaced by D107)
- **Decision (Dmitry):** the MVP ships as a web app that can be added to the home screen and works offline. How to build iOS (a native shell around the web app, or native Swift) is decided after the MVP.
- **Reason:** one product to finish and test first. Installed web apps are also exempt from Safari's 7-day storage limit.
- **Cost:** none now. The shared core and the platform-neutral data (PMTiles, JSON, the database API) keep the iOS option open.

### D47. Accounts and sync are in the MVP, optional for the user
- **Decision (Dmitry):** sign-in is optional. Signed out, everything works on the device as today. Signed in, cities sync between devices.
- **Reason:** Safari deletes a site's stored data after 7 days of use without a visit, unless the site was added to the home screen. Without an account, a user could lose their whole map.
- **How:** Supabase (Postgres + Auth) in the EU; Free plan while building, Pro (from $25 a month, spend cap on) at launch, because Free pauses inactive projects.
- **Alternative:** Cloudflare D1 (cheaper, but sign-in, row-level security and sync would all be hand-built).

### D48. Sign-in with Google and an email link; Apple later
- **Decision (Dmitry, 2026-12-05):** the MVP offers Google and an email link. Sign in with Apple comes with the iOS app.
- **Reason:** Apple sign-in needs the paid Apple Developer Program ($99 a year), which only pays off once there is an iOS app. Apple's App Store rules require it there anyway when an app offers other third-party sign-ins.
- **Needed:** an email sender on our own domain for the sign-in links. Supabase's built-in sender is rate-limited and meant for testing. The provider is chosen once the domain exists.

### D49. Navigation: Map · Stats · Profile
- **Decision (Dmitry):** three sections. A bottom tab bar on phones and a left rail on desktop, with real addresses (`/`, `/stats`, `/stats/FR`, `/profile`). There's room for a 4th tab (Trips) after the MVP.
- **Profile** holds what the earlier proposal called Settings: theme, units (km by default), home city (optional), export and import, sign-in, delete account, about and credits.

### D50. Statistics v1 is built only from saved cities; no visit dates
- **Decision (Dmitry):** Stats v1 has the headline numbers, a world grid (193 squares by continent), a countries table, country pages, the cities list and a share image. Nothing extra is asked when a city is added.
- **Visit dates are never typed on a city.** They will come from trips (after the MVP), and a city's dates are derived from the trips it belongs to.
- **Supersedes D28** (stats page after launch) and the visit-date idea in the removed proposal.

### D51. Flags: launch with clearly licensed flags
- **Decision (Dmitry):** country flags from an MIT-licensed SVG set; region flags from Wikimedia Commons only where the licence allows reuse, with source and licence recorded per file. A region without a usable flag shows its country's flag. Updates D30.

### D52. The design system is applied after the technical work, before launch
- **Decision (Dmitry):** when MVP phases 1–4 work, his full design system is applied across the app (MVP phase 5).
- **Prepared from MVP phase 1:** every visual value is a token, screens are built from shared components, and the map, charts and share image read the same tokens. The glow-up is then a restyle, not a rebuild.

### D53. A saved city is identified by user + city, and sync never creates duplicates
- **Decision:** a visit's identity is the pair (user, `cityId`), enforced by the database as the primary key. There is no separate random id per visit.
- **Reason:** with a random id made on each device, adding Paris on two offline devices would create two rows for one city, breaking "never two live rows for the same city". With (user, city) as the key, a duplicate cannot exist, and merging devices is a simple upsert. Trips will reference a visit by the same pair.
- **Also decided:**
  - a removal sets `deletedAt` (other devices learn about it); adding the city again clears it;
  - "latest change wins" uses the server's clock, not the phone's, because phone clocks drift;
  - re-tagging a city after a map-data update is not a user change: it doesn't touch `updatedAt`, so a data update never re-syncs every user's whole list.
- **Alternative:** a device-made UUID plus a unique index on live (user, city) rows. That also prevents duplicates, but sync then has to merge two ids for one city.

## Phase 0: data pipeline (2026-11-14)

### D1. Python for the pipeline, plain JavaScript for shared app logic
- **Decision:** The build steps are Python (pyarrow, geopandas, shapely). The code the app reuses (`shared/*.js`) is plain ES modules with zero dependencies.
- **Reason:** Python has the best-tested geometry tools, and the pipeline only runs on our machine. The browser code stays tiny and framework-free, so Phase 1 can use any build tool.
- **Alternatives:** DuckDB with its spatial extension (fast, but its extensions are downloaded at runtime: one more thing to pin, and it was blocked here). An all-Node pipeline (weaker geometry libraries).

### D2. tippecanoe 2.79.0 for map tiles, installed from conda-forge
- **Decision:** Polygons are turned into PMTiles with tippecanoe, pinned and installed via micromamba from conda-forge (`pipeline/setup.sh`).
- **Reason:** tippecanoe is the industry standard and keeps shared borders identical when simplifying (`--detect-shared-borders`), so there are no slivers between regions. conda-forge supplies a prebuilt binary on Linux and macOS.
- **Alternatives:** Writing tiles ourselves in Python (more code to maintain). Building tippecanoe from source (GitHub downloads were blocked here; slower).

### D3. What counts as a "region"
- **Decision:** A region is an Overture `region` division. That's the first level below the country, the same thing OSM tags `admin_level=4` in most countries. Fallback chain: `region` → `macrocounty` → `county` → the whole country as one region. Only coastline-clipped `land` shapes are used.
- **Reason:** Overture describes levels by type, not by OSM number, and the `region` type comes with the ISO 3166-2 code we need as a key. Overture has no level-3 ("macroregion") data in this release, so the chain starts at the next level down.
- **Effect:** 3,975 regions in 272 countries and territories. Countries with no subdivisions (the Vatican, Gibraltar, the Falklands, Antarctica…) are one region each. Cocos Islands, Gaza, the Paracels, the Spratlys and the Kurils use `county`. The full list is in `build/regions.report.json`.

### D4. Region keys: ISO 3166-2, else a documented fallback
- **Decision:** The key is the ISO 3166-2 code (`FR-IDF`). Where ISO has none (371 regions, mostly small island districts), the key is `<CC>-X<first 6 hex characters of the Overture division id>`, e.g. `MC-X044806`. A whole-country region's key is the country code itself (`VA`).
- **Reason:** Real ISO suffixes are at most 3 characters, so a 7-character `X…` suffix can never clash with one. Overture division ids are designed to stay stable across releases, so the fallback keys stay stable too. A test checks that every key matches one of these patterns.

### D5. Half-mapped countries become a single region
- **Decision:** If a country's regions cover less than 50% of its land, the whole country becomes one region. Today this applies to the West Bank (0.4% covered), São Tomé and Príncipe (14%) and Macau (32%).
- **Reason:** Otherwise most cities fall outside every region and get pushed into a neighbouring country. Nablus and Ramallah were being filed under Israel before this rule.
- **Alternatives:** Inventing a "rest of country" region (confusing for users). Hand-drawing regions (not maintainable).

### D6. Cities: GeoNames `cities1000`
- **Decision:** ~162,000 places with 1,000+ people (or an administrative seat), with alternate names from `alternateNamesV2`.
- **Reason:** GeoNames gives reliable population figures (needed for ranking) and names tagged by language (needed for "Moskva" and "Moscow"). CC BY 4.0 allows commercial use with attribution.
- **Alternatives:** Overture localities (same licence family as the borders, but population coverage is patchy, which hurts the "Paris FR before Paris TX" ranking).
- **Excluded:** places GeoNames marks as historical or abandoned; city sections (`PPLX`, e.g. "East New York"); and numbered districts named after a bigger city within 15 km in the same region ("Paris 15 Vaugirard", "Marseille 03"): 41 places.

### D7. A city's region is precomputed; its country comes from the region
- **Decision:** At build time each city is placed in the region polygon containing it. A city just off the coastline polygon (ports, islands, river mouths) snaps to the nearest region of the country it lies in, within 25 km, or within 150 km of the same country as a last resort. The city's country is then the region's country, not GeoNames' country.
- **Reason:** It meets data rule 4 (no geometry in the browser), and cities, regions and countries can never disagree. Result: 99.65% of cities fall inside a polygon, 567 snap, none are left without a region. The 463 cities whose country differs from GeoNames are listed in `build/cities.report.json`. Most are in disputed areas (see D8) or sit within a few hundred metres of a border.

### D8. Disputed territories: Overture's neutral view ✅ *confirmed by Dmitry 2026-11-14*
- **Fact:** CLAUDE.md asks for the de facto (who controls it) view. This Overture release ships **no perspective data** (`perspectives` is empty on every division). Its default view puts disputed areas in separate pseudo-countries with `X?` codes: Kosovo `XK`, West Bank `XW`, Gaza `XG`, Golan `XH`, the Kurils `XU`/`XI`/`XO`/`XA`, Abyei, Bir Tawil and others. Crimea and Sevastopol are inside Ukraine (`UA-43`, `UA-40`).
- **Decision:** ship Overture's neutral view unchanged. Dmitry confirmed this on 2026-11-14. It replaces the "de facto" default in CLAUDE.md.
- **Reason:** A true de facto view would mean maintaining our own list of territorial claims, a political and legal call that's the product owner's to make. Region overrides (`data/region-overrides.csv`, `set_country`) make it a data change later, not a code change.

### D9. Two override tables, each row with a reason
- `data/region-overrides.csv`: change a region's key, name or country. It's currently empty.
- `data/city-overrides.csv`: force a city into a region when its GeoNames point is wrong. It currently has one row: Caracas, whose point sits in Chacao (Miranda); it moves to Distrito Capital.
- The build refuses rows without a reason, and rows that match nothing.

### D10. Search: what is matched and how it's ranked
- **Matching:** the query is normalised (accents and case removed, `ß→ss`, `ø→o`, punctuation becomes a space) and compared as a prefix against each city's names:
  - its main and English names;
  - names in its country's languages, or with no language tag;
  - names in ~30 widely used languages, for cities over 100,000 people only;
  - a name starting from its 2nd word, so `york` finds New York.

  At most 40 names per city. Suggestions start at **2** characters (D17).
- **Ranking:** score = population × 20 if the query equals the whole name × a weight for the kind of name matched (main name 1, local-language name 0.3, foreign language 0.1, later word 0.2, name without a language tag 0.1). The constants live in `pipeline/config.py` and ship in the search manifest, so tuning them doesn't need an app release.
- **Why:** pure population ranking made "san" return Shanghai (via its Lithuanian name) and Sydney (via its Latin name). These weights keep "Paris, Île-de-France, FR" first, "Bath, England" before Bathinda, and Santiago and São Paulo at the top of "san".
- **Display:** `City, Region, CC`. When the user matched an alternate name, the suggestion also carries it (`Gothenburg … [matched "Göteborg"]`), so Phase 2 can show it.

### D11. Search index split into small files ("shards")
- **Decision:** Keys are grouped by their first 2 letters (`pa.json`). A group with more than 600 keys is split by one more letter, recursively (`san` → `sant` → …, up to 12 letters). For a split prefix of 3+ letters, a small **head** file holds every exact match plus the 40 best other cities. That result is provably identical to searching the full list; a test checks it for all 269 split prefixes. Non-Latin prefixes use hex file names (`мо` → `xd0bcd0be.json`).
- **Reason:** One keystroke loads one file: median 0.2 KB, largest ~66 KB (~22 KB compressed), so suggestions stay well under 100 ms on 4G. Searching a cached file takes under 5 ms.
- **Cost:** ~21,000 small files. Fine for R2 and a CDN, and uploads are scripted in Phase 4.
- **Alternatives:** One big file (~40 MB, too slow on phones). A search server (costs money, can be overloaded, against the static-first plan).

### D12. One normaliser, two languages, enforced by a test
- `pipeline/textnorm.py` builds the index and `shared/normalize.js` queries it. Both read the same `shared/fold-map.json`. A test runs both on 20,000 real place names and fails on any difference.

### D13. Map tiles carry only keys; names live in JSON
- Tiles hold `id` (region key) and `cc` only. The map colours visited regions with MapLibre `feature-state`, using `promoteId: "id"`. Names, bounding boxes and label points are in `regions.v2026-10.json`. That keeps tiles small (world view ~300 KB) and lets names be fixed without rebuilding tiles. Regions go up to zoom 10 and countries to zoom 8; the map scales them beyond that.

### D14. Versioned, reproducible outputs
- Everything is pinned in `pipeline/config.py` and `pipeline/requirements.txt`, and every output sits under `dist/data/v2026-10/` with the version in the file names. GeoNames has no releases, so `manifest.json` records each input file's SHA-256 and the download date.

### D15. Cloud build environment
- I created a personal cloud environment (`regoin-tracker`, named after the repository's original spelling; the repository is now `region-tracker`) that also allows `download.geonames.org`, because the default one blocked it. No secrets are involved.

### D16. Countries are UN member states; everything else is a territory ✅ *Dmitry, 2026-11-14*
- **Decision:** "Countries visited" counts only the 193 UN member states (`data/un-member-states.txt`, flagged `un: true` in `countries.v2026-10.json`). Dependencies (Puerto Rico, Réunion, Greenland…), the observer state Vatican City and disputed territories (Kosovo, Gaza Strip…) keep their own regions and appear in the progress list, but count as territories, not countries. They are not merged into France, the USA or Denmark.
- **Effect:** `stats()` returns `countries` (UN members) and `territories` separately. The build stops if any UN member is missing from the boundary data.

### D17. Suggestions from the 2nd character; names instead of pseudo-codes ✅ *Dmitry, 2026-11-14*
- **Decision:** suggestions start at 2 characters, so `東京` (Tokyo) and `Ub` are findable. The CLAUDE.md flow was updated to match.
- **Guard against noise:** a 2-character key is indexed only if it's a city's main name or written in a non-Latin script. 2-letter Latin alternates are mostly abbreviations or old forms (Chongqing was matching "Pa"). Names with no language tag (often old romanisations like "P'an-yü") now weigh 0.1 instead of 0.3.
- **Pseudo-codes:** territories with Overture's `X?` codes show their name in suggestions (`Gaza, Gaza Governorate, Gaza Strip`; `Pristina, District of Prishtina, Kosovo`), never the code. When the region and territory names are the same, the name is shown once.

## Phase 1: map shell (2026-11-14)

### D18. Plain JavaScript + Vite; MapLibre 6 and PMTiles; versions pinned
- **Decision:** No UI framework. The app is small ES modules in `app/src/`, built with Vite 8.3.5. Map: MapLibre GL JS 6.16.0 and pmtiles 4.5.0. All versions are pinned exactly and were at least two weeks old when chosen, so they've had time to get bug-fixed.
- **Reason:** The smallest bundle and the fewest moving parts to keep updated for years. The whole app is ~300 KB compressed, and almost all of that is MapLibre itself.
- **Alternatives:** React/Svelte (more to update, little benefit for a map plus a few panels).
- **Gotcha recorded:** MapLibre 6 finds its background "worker" script at runtime, which bundlers can't see. We import it explicitly (`?url`) and call `setWorkerUrl`. A build step also adds a preload hint so it downloads in parallel with the main script.

### D19. Our own minimal basemap, no third-party map service
- **Decision:** The background colour is the sea, our `countries` tiles are the land, and our region and country lines sit on top. Country labels (and region labels from zoom 4.5) come from the metadata JSON. Label fonts are Noto Sans glyphs we host ourselves (from `smp-noto-glyphs`, MIT; font under OFL). Only the Latin, Greek and Cyrillic ranges are shipped (~750 KB on disk, and only the ranges a label needs are fetched). Chinese, Japanese and Korean labels use the device's fonts.
- **Reason:** No outside dependency can go down, rate-limit us or start charging. It's the calm, minimal look the brief asks for, and it costs nothing at any traffic level.
- **Alternatives:** OpenFreeMap or Protomaps basemaps (more detail than we need, and an outside dependency). They remain an option for street-level detail later.
- **Licence check:** a glyph generator without a stated licence (`maplibre-font-maker-node`) was rejected.

### D20. One design-tokens file drives the UI and the map
- **Decision:** `app/src/styles/tokens.css` holds every colour, type size, spacing value, radius, shadow and the timing of animations, including `--map-*` colours. The map style reads them at runtime (`readMapTokens`), and `style.js` contains no colours (a test enforces this). Dark theme follows the device setting, or `data-theme` on `<html>`.
- **Guard:** `tests/tokens.test.js` checks WCAG 2.1 AA contrast for every text/background pair in both themes, and that the two copies of the dark theme are identical.

### D21. A region "card" rather than a map-anchored popup
- **Decision:** Clicking a region highlights it and opens a card. On desktop it floats top-left; on phones it's a bottom sheet. It shows the region name, the local name when it differs, the country, a "Territory" tag for non-UN places, visited status and the visited cities. Hovering on desktop shows a small name tooltip. Esc, the close button or a click on the sea closes the card.
- **Reason:** An anchored popup covers the map exactly where you clicked, gets cramped with a list of cities, and is awkward on phones. A card has room and stays readable.

### D22. Globe by default, remembered per device; no rotation or tilt
- **Decision:** The first view is the globe, sized to fill ~85% of the screen. The Map/Globe choice is saved in the browser (per device; user data stays in IndexedDB later). Rotation and tilt are off, so the map stays calm and north-up.

### D23. Errors are visible and polite
- Tiles fail → "Some map data didn't load. [Try again]".
- Offline → "You're offline…", which clears itself when the connection returns.
- Names fail → "Region names couldn't load. [Try again]".
- No WebGL → a plain explanation instead of a blank page.
- Cancelled tile requests (normal while the map moves) are deliberately ignored.

### D24. Speed budget: how we measure it, and where we stand
- **Definition:** "Mid-range phone on 4G" = 4× slower CPU, 9 Mbit/s down, 1.5 Mbit/s up, 60 ms latency. The e2e test enforces first map frame < 2 s with this profile. The stricter Lighthouse "slow 4G" (1.6 Mbit/s, 150 ms) is measured and reported, not enforced.
- **Today (headless Chromium with software graphics, so pessimistic):** typical 4G ≈ **1.9 s** (median of 3; single runs vary 1.8–2.1 s) ✅, a thin margin. Slow 4G ≈ 4.3 s: about 600 KB must arrive at 1.6 Mbit/s, and each PMTiles lookup costs a full round trip.
- **What we did:** coarser geometry for zoomed-out tiles (`--low-detail=10`; world tile 138 → 73 KB), worker preload, and labels and names loaded after the first frame.
- **Planned for Phase 4:** serve tiles as plain cached URLs from Cloudflare's edge (a small Worker reading the PMTiles file in R2, the standard setup). That removes the header → directory → tile round trips, plus a ~0.5 s gap where a busy phone decodes the PMTiles directory. Expected gain: ~0.6 s on typical 4G, more on slow networks. Until then the margin is thin, so the e2e check uses the median of 3 runs.

### D25. Land area added to region and country metadata
- `area` (km²) is in `regions.v2026-10.json` and `countries.v2026-10.json`. Labels use it, so big countries win label space when zoomed out (scattered island groups no longer crowd the globe). It's also ready for "area visited" stats later.

### Known gaps, scheduled
- Selecting a region by keyboard alone isn't possible yet. Arrow keys, + and − move the map, and Phase 2's search is the keyboard path to a place. Full keyboard and screen-reader review is in Phase 3.
- Security headers (CSP: MapLibre needs `worker-src` for its module worker), cache headers and CDN compression come in Phase 4.

## Phase 3.1: map readability (2026-11-15)

Feedback (Dmitry):
- too many city dots;
- big cities looked like villages;
- region names got lost;
- lakes were missing;
- France's regions felt meaningless;
- he wanted a way to hide all text.

Answers: no uppercase (size and weight only, like Google Maps); France option (b); small towns only at the closest zoom; major rivers yes; no other countries.

### D41. France uses its 22 historical regions
- **Decision (Dmitry):** Alsace, Lorraine, Burgundy, Upper and Lower Normandy, Brittany… the regions of 1982–2015, instead of the 13 merged regions of 2016 (Grand Est…). They're culturally meaningful.
- **How:** `data/groupings/FR.csv` groups the 96 departments plus the Métropole de Lyon. It's hand-written from the official 1982 composition, and the build fails if any department is unmatched.
  - English names, with French as the local name (Burgundy / Bourgogne).
  - The six regions whose territory is unchanged keep their current ISO codes: Île-de-France `FR-IDF`, Brittany `FR-BRE`, Corsica `FR-20R`, PACA `FR-PAC`, Pays de la Loire `FR-PDL`, Centre-Val de Loire `FR-CVL`.
  - The others get pinned fallback keys (D38).
- **Data version** goes to `2026-10.3`, and saved cities move automatically (D37).

### D42. Lakes and major rivers (Natural Earth, public domain)
- **Source:** Natural Earth 10m lakes (1,355) and river centrelines, size classes 0–6 (397 rivers: Nile, Danube, Volga, Rhine, Seine, Thames…). Each feature appears from Natural Earth's own recommended zoom. Lakes are drawn in the sea colour above land and region fills; lake and river names are in a blue tone.
- **Cost:** about 2 MB of tiles. `naciscdn.org` was added to the build environment. The files are downloaded once and reused, like GeoNames (D40).
- **Rejected:** Overture's water data (29 GB download, far more detail than needed).

### D43. Text hierarchy by size and weight; tiers for cities
- **Fonts:** Noto Sans Regular, Medium and Bold, generated by `pipeline/tools/build_fonts.py` from `@fontsource/noto-sans` (OFL) with fontTools (MIT) and `@kartore/glyphore` (MIT/Apache). Before this the map had one weight only.
- **City tiers** (`build_places.py`):

  | Tier | Which cities | Dot appears | Name |
  |---|---|---|---|
  | Capital | national capitals | zoomed out (zoom 3 at the latest) | **Bold**, ringed dot |
  | Big | 1M+, or the region centre | zoomed out | **Medium** |
  | Medium | 100k–1M | zoom 5–6 | Regular, dark |
  | Town | 15k–100k | zoom 7–8 | Regular, smaller, grey |
  | Village | <15k | zoom 10 (closest) only | Smallest, grey |

  A **region centre** is the largest city of one of *our* regions, or an official seat (GeoNames PPLA) of at least 20,000 people. GeoNames tags some hamlets as seats (West Ilsley, pop. 332).
- **Regions** use lighter grey, regular weight and slight letter spacing, with no dot, so they never look like cities.
- **Countries** are bold and largest.
- **Label priority**, the order in which collisions are won: country > your visited cities > capitals and big cities > lakes > regions > other cities > rivers. Region names now win against towns, and lake names against both.
- **Tokens:** all sizes (`--map-text-*`), fonts (`--map-font-*`) and colours (`--map-label-city`, `--map-label-region`, `--map-water-label`, `--map-river`) live in `tokens.css`, and contrast is tested in both themes. The tests caught nearly invisible dark-mode rivers.

### D44. "Map display" panel: City dots and Names
- One button on the map (the layers icon, above zoom) opens two switches:
  - **City dots:** other cities' dots and names. Your visited cities always stay.
  - **Names:** every name on the map, for a clean view.
- Both are remembered on each device. The panel is keyboard-operable, uses switch semantics for screen readers, and Esc closes it. It replaces D39's single dots button.

## Phase 3: map-first adding + better regions (2026-11-15)

### D37. One place for the data version; this release is `2026-10.2`
- `data/data-version.json` is the only place the map-data version is set. The pipeline, the app, the dev server and the tests all read it, and it keeps a short history of changes.
- **Bumped to `2026-10.2`,** because region keys changed (D36). Every published file has a new name, so CDN caches can't mix versions.
- **Saved cities are re-checked automatically.** A browser test proves a London saved under the old `GB-ENG` key moves to Greater London.

### D38. How the per-country levels (D36) were built
- **Tables:** `data/region-levels.csv` lists each country's building blocks and grouping table, with a reason per row. The build **stops** if a building block is missing from its table, so nothing can silently fall into the wrong region.
- **UK** (`data/groupings/GB.csv`, hand-written and verified by tests):
  - England's 151 units are grouped into 47 ceremonial counties, with the City of London inside Greater London.
  - Stockton-on-Tees straddles Durham and North Yorkshire and is placed in County Durham, where most of it lies.
  - Scotland's 32, Wales' 22 and Northern Ireland's 11 units are kept one-to-one with their ISO 3166-2:GB codes (Highland = `GB-HLD`).
  - UK total: 112 regions.
- **Serbia:** the 25 district units are kept one-to-one with ISO codes `RS-00` (Belgrade) to `RS-24`. Serbia's 5 other official districts are in Kosovo, which is its own territory in the neutral view (D8), so Serbia has **25** regions, not 30.
- **Slovenia, North Macedonia, Malta:** the groupings come from Wikidata (CC0) via `pipeline/tools/fetch_groupings.py`, and the output is committed. The build never calls Wikidata, so it stays reproducible offline.
  - Slovenia: 212 municipalities → 12 statistical regions, with SURS English names (Central Slovenia, Drava…) and Slovene local names.
  - North Macedonia: 71 → 8 statistical regions. Two manual rows with reasons: the City of Skopje has no code in Overture, and Prilep is missing in Wikidata.
  - **Malta:** 68 councils → Malta's **6 official regions** (Eastern, Western, Port, Northern, Southern, Gozo). These are the regions Wikidata links fully; the older 6 statistical districts are only partly linked there.
- **Keys:** a grouped region without an ISO code gets `<CC>-X` + the first 6 hex characters of sha1("CC:region name"), e.g. Greater London = `GB-XF82478`. Tests pin these keys, so they can never change silently.
- **Network:** the build environment now allows `query.wikidata.org`, `www.wikidata.org`, `commons.wikimedia.org` and `upload.wikimedia.org`. Only the groupings script and, later, the flags (Phase 4) use them.

### D40. GeoNames downloads are pinned once cached (bug found by a clean rebuild)
- **Bug:** GeoNames changes its files daily. On a re-run, the download step saw a new file size and *resumed*, gluing today's file onto yesterday's and corrupting both zips. A full clean rebuild before release caught it.
- **Fix:**
  - A cached GeoNames file is reused, which makes rebuilds identical. `download.py --refresh-geonames` fetches fresh files deliberately, always as a complete download to a temporary name, swapped in only once complete.
  - Every zip is integrity-checked, and a corrupt one is downloaded again automatically.
  - Overture files are versioned releases and still resume safely.
- **Also fixed:** `run_all.sh` now stops at the first failing step. Before, a failure inside a combined command let later steps run on missing data.

### D39. Cities on the map
- **New file `places.v<version>.pmtiles`:** all 162k cities. Each one appears from a zoom level set by its population:
  - 5M+: zoom 1
  - 1M+: zoom 2
  - 300k+: zoom 3
  - 100k+: zoom 4
  - 40k+: zoom 5
  - 15k+: zoom 6
  - 5k+: zoom 7
  - smaller: zoom 8
  - capitals appear one level earlier.

  Names appear from zoom 5 (D35: only dots when zoomed out). Visited cities are teal dots with teal names; other cities are muted grey dots, colour role `--map-place-*`.
- **Tapping a dot** (with a finger-sized margin) opens the city popup instead of the region card. The popup's button gets keyboard focus, and Esc closes it.
- **Show/hide control** (a map button above the zoom buttons, remembered per device): it hides other cities' dots and names. **Your visited cities always stay**, because they're your data. That's easy to change if wanted.
- **Region card:**
  - `places/<regionId>.json` lists every city of a region, largest first (typically 0.5 KB, at most ~96 KB). It's loaded when the card opens, and powers the quick-add buttons (the 8 largest not yet visited) and the region search.
  - Each visited city has ✕ to remove it, with Undo.
  - Adding from the card or popup doesn't move the camera, because you're already looking at the place.
- **Speed:** unchanged. Median first frame on this build machine was 2.15 s against 2.3 s for Phase 2 (D31). The edge-tiles change in Phase 5 remains the fix.

## Plan revision after Phase 2 feedback (2026-11-14)

### D35. Map-first adding, cities stay the only truth
- **Feedback (Dmitry):**
  - users browse the map and want to add from it, not only from the search bar;
  - with no city names on the map, it's easy to forget a city you visited.
- **Decision (agreed):**
  - show cities on the map as dots; names appear when zoomed in, and zoomed out only dots;
  - visited cities' dots stand out;
  - a map control hides or shows the dots;
  - tapping a city opens a small popup with Add, or Remove;
  - the region card gets quick-add chips (the region's largest cities), a region-scoped search, and remove buttons.
- **Rejected (both):** marking a region visited without a city. It would break data rule 1 and every future stat that depends on cities (list, trips, timeline).
- **Cost:** a new city-places tile layer. It's loaded after the first frame, so it doesn't count against the speed budget.

### D36. Region level chosen per country (`data/region-levels.csv`)
- **Feedback (Dmitry):**
  - UK regions (England, Scotland…) are too coarse;
  - Slovenia's 212 municipalities are too fine.

  A scan of region counts per UN country found three more outliers: North Macedonia 71, Malta 68, and Serbia, which has only 2.
- **Decision (agreed):**
  - **UK:** England's 48 ceremonial counties, Scotland's 32 council areas, Wales' 22 principal areas, Northern Ireland's 11 districts. London is one "Greater London" region, not 33 boroughs.
  - **Slovenia:** 12 statistical regions.
  - **North Macedonia:** 8 statistical regions.
  - **Malta:** 6 statistical regions.
  - **Serbia:** 29 districts + Belgrade.
  - Everything else stays as in D3.
- **How:** a per-country level table plus documented grouping tables (smaller official units → the agreed regions) where Overture has no ready-made level. That's needed for the UK ceremonial counties and the statistical regions. Keys are ISO 3166-2 where it exists, otherwise documented fallback keys (D4).
- **Saved cities:** a new data version triggers the automatic re-check (D32), so cities move to their new regions and none are lost.

## Phase 2: add a city (2026-11-14)

### D31. Speed is a separate report until Phase 4
- **Fact:** "4× slower CPU" is relative to the machine running the test, and headless Chromium draws with software graphics. Measured back to back on the same (busy, shared) build machine, the Phase 1 and Phase 2 builds gave the same result: medians 2.33 s and 2.38 s on typical 4G. Phase 2 added no load time; the machine was slower than on the day of D24.
- **Decision:** the functional browser tests (`npm run test:e2e`) no longer fail on timing. `npm run perf` reports first-frame times against the 2 s budget with ✔/⚠ (`PERF_STRICT=1` makes it fail). It becomes a hard check again in Phase 4, on the real hosting, where edge-served tiles remove ~0.6 s (D24).
- **Startup kept lean:** the search index loads on first focus of the search box, and saved cities load after the first map frame.

### D32. Visits live in IndexedDB on the device, with a safe fallback
- **Store:** database `region-tracker` v1, with object stores `visits` (key `cityId`, fields exactly as data rule 1) and `meta` (`dataVersion`). Future format changes add numbered upgrade steps; old steps are never edited.
- **Durability:** the app asks the browser for persistent storage, so data isn't evicted when space is low. If IndexedDB is unavailable (some private modes), the app keeps working in memory and says politely that cities won't be kept.
- **Tabs:** open tabs stay in sync through `BroadcastChannel`.
- **Data updates:** when `DATA_VERSION` changes, every saved city is looked up again in the new index (by id; the name picks the shard) and its region and country are updated. A city missing from the new index keeps its old values and is never deleted.

### D33. Adding a city
- **Picking a suggestion:**
  - the city is saved;
  - its region (`feature-state visited`) and country (light outline, D27) are derived and highlighted;
  - a dot is drawn (GeoJSON source `visited-cities`);
  - the camera flies there (zoom ≥ 5.5, never zooming out; it jumps instead when the device asks for reduced motion);
  - "Added X · Undo" appears for 6 s, paused while hovered or focused.
- **The search box stays focused and cleared,** ready for the next city.
- **Picking a city already on the list** only flies to it ("X is already on your list"). Saved cities show a "Visited" tag in suggestions.
- **Search box behaviour:** it follows the WAI-ARIA combobox pattern. ↑/↓ move, Enter picks (the first suggestion if none is highlighted), Esc closes the list, a second Esc clears the text, and "/" focuses the box from anywhere. Polite messages for no results, a slow connection and offline.
- **Bugs caught by the new tests and fixed:**
  - the browser's own "Esc clears a search box" behaviour ran on top of ours;
  - a list refresh lost the keyboard highlight;
  - a highlight could stay stuck if Undo was pressed mid-flight, because `isStyleLoaded()` is briefly false while tiles load;
  - on phones, the Map/Globe switch was cut off and the confirmation covered the credits.

### D34. Tokens: palette + roles (implements D26)
- `tokens.css` holds `--palette-*` raw colours and role tokens (`--color-*`, `--map-*`). Tests enforce three rules:
  - roles reference palette colours only;
  - `app.css` uses roles only (no palette names, no hex);
  - every text/background role pair meets WCAG AA in both themes. This caught the dark-mode Undo colour, now `--palette-teal-700`.

## Plan approval (2026-11-14)

### D26. Colours stay; the token system becomes palette + roles
- **Decision (Dmitry):** keep the current colours for now. Make them easy to replace when the design system is done.
- **How:** `tokens.css` gets two layers.
  - **Palette:** raw colours, e.g. `--palette-teal-600`.
  - **Roles:** what each colour is used for, e.g. `--color-accent: var(--palette-teal-600)`, `--map-visited-fill`.
  - Components and the map use **roles only**. A new design system replaces the palette, and remaps a few roles if needed; no component code changes.

### D27. Visited countries get a light outline; adding shows "Added X · Undo"
- **Decision (Dmitry):** a country with at least one visited city gets a light accent outline. Its regions still carry the fill. Adding a city shows a short confirmation with Undo.

### D28. A small counter now; a stats page after launch
- **Decision (Dmitry):** Phase 3 shows only a very small counter (cities · countries · regions). A dedicated page with timeline, single-country view and trips comes after launch. Per-country counters come with accounts (Phase 5).

### D29. Phase 4 runs on free tiers; error logging is our own endpoint
- **Decision:** there's no domain yet, so the free Cloudflare plans and the free `*.pages.dev` address. Errors from users' browsers are sent (deduplicated and rate-limited) to a small endpoint on the Worker we need for tiles anyway, and kept in Cloudflare's own logs.
- **Reason:** it's free and private (no third party sees users' data), there's no extra account or cookie notice, and it reuses infrastructure we already run.
- **Alternatives:** Sentry (richer dashboards, but a third party, and its free tier is capped). We can add it later if the volume or the need for analysis grows.

### D30. Flags in the region card (Phase 3)
- **Country flags:** an MIT-licensed SVG flag set, which renders the same on every device. Emoji flags show as letters on Windows.
- **Region flags:** a pipeline step follows each region's Wikidata link to its flag on Wikimedia Commons. It keeps only public-domain or attribution-licensed files, cleans each SVG (removes scripts), records credits, and falls back to the country flag. Expected coverage is about 60–80% of regions. The build environment will need access to `www.wikidata.org` and `commons.wikimedia.org`.

## Answered product questions (2026-11-14)

1. Disputed borders: keep Overture's neutral view (D8).
2. Pseudo-codes: show names (D17).
3. Overseas territories: separate, with their own regions; only UN member states count as countries (D16).
4. Search starts at 2 characters (D17).
