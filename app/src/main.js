import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/tokens.css';
import './styles/components.css';
import './styles/app.css';
import './styles/mobile.css';
import { readMapTokens } from './map/tokens.js';
import { createRegionMap, webglSupported } from './map/region-map.js';
import { createRegionCard } from './ui/region-card.js';
import { describeArea, describeCountry, describeRegion } from './ui/region-model.js';
import { createNotices } from './ui/notices.js';
import { createToast } from './ui/toast.js';
import { createSearchBox } from './ui/search-box.js';
import { createProjectionToggle, savedProjection } from './ui/projection-toggle.js';
import { MapDisplayControl, savedDisplay } from './ui/map-display.js';
import { createCityPopup } from './ui/city-popup.js';
import { loadRegionPlaces } from './data/region-places.js';
import { loadFlags, loadMeta } from './data/meta.js';
import { openStorage } from './data/storage.js';
import { createVisitsStore } from './data/visits-store.js';
import { createProfileStore, applyTheme, themeHint } from './data/profile-store.js';
import { createSearchIndex } from './data/search-index.js';
import { createPlaceSearch } from './data/place-search.js';
import { deriveVisited, regionSteps, stats } from '../../shared/visits.ts';
import { countsLine, el, formatNumber } from './ui/format.js';
import { createRouter } from './router.js';
import { createNav } from './ui/nav.js';
import { fillIcons } from './ui/icons.js';
import { createPhone, createRegionSheet } from './ui/phone.js';
import { PHONE } from './ui/screen.js';
import { dataUrl, DATA_VERSION, APP_VERSION } from './config.js';

const $ = (sel) => document.querySelector(sel);
applyTheme(themeHint()); // before the map reads its colours
fillIcons();
const nav = createNav($('.nav'));
const notices = createNotices($('#notices'));
const toast = createToast($('#toast'));
const state = { meta: null, flags: null, selected: null, store: null, profile: null, places: new Map() };

function fatal(text) {
  $('#map').dataset.state = 'error';
  $('#map').replaceChildren(Object.assign(document.createElement('p'), { className: 'map-fallback', textContent: text }));
}

if (!webglSupported()) {
  fatal('Your browser can’t show the map because WebGL is turned off or not supported. Try an up-to-date Chrome, Safari, Firefox or Edge.');
} else {
  start();
}

function start() {
  const visits = () => state.store?.visits ?? [];
  /** `id`: a region, or a place picked in the search: "country:MV", "area:Santorini" (D90). */
  const cardModel = (id) => {
    const about = { ...state.meta, flags: state.flags, visits: visits(), places: state.places.get(id) ?? null };
    if (id.startsWith('country:')) return describeCountry(id.slice(8), about);
    if (id.startsWith('area:')) return describeArea(placeSearch.area(id.slice(5)), about);
    return describeRegion(id, about);
  };
  const loadCardPlaces = (id) => {
    if (id.startsWith('country:')) return placeSearch.countryCities(id.slice(8));
    if (id.startsWith('area:')) {
      return Promise.all(placeSearch.area(id.slice(5)).regions.map(loadRegionPlaces)).then((lists) => lists.flat().sort((a, b) => b.population - a.population));
    }
    return loadRegionPlaces(id);
  };
  const closeCard = () => { rm.select(null); state.selected = null; card.hide(); };
  const card = createRegionCard($('#region-card'), {
    onClose: closeCard,
    onAdd: (p) => addCity({ ...p, countryIso: state.meta?.regions?.[p.regionId]?.cc ?? p.regionId.split('-')[0] }, { fly: false, source: 'map' }),
    onRemove: (c) => removeCity(c.cityId),
  });
  function openCard(id) {
    card.show(cardModel(id));
    if (!state.places.has(id)) {
      loadCardPlaces(id).then((list) => { state.places.set(id, list); card.update(cardModel(id)); })
        .catch((err) => { console.warn('[places]', err); state.places.set(id, []); card.update(cardModel(id)); });
    }
  }
  const tooltip = $('#tooltip');
  const projection = savedProjection('globe');
  const display = savedDisplay();

  const rm = createRegionMap({
    container: $('#map'),
    tokens: readMapTokens(),
    projection,
    showPlaces: display.places,
    showLabels: display.labels,
    onCityClick(city) {
      tooltip.hidden = true;
      cityPopup.open(city);
    },
    onSelect(id, at) {
      cityPopup.close();
      state.selected = id;
      if (id == null) return card.hide();
      openCard(id);
      if (PHONE.matches) rm.keepInView(at, phone.covered());     // the card must not hide the region you tapped
    },
    onHover(id, point) {
      if (id == null || !state.meta) { tooltip.hidden = true; return; }
      const m = describeRegion(id, state.meta);
      tooltip.textContent = m.placeLine ? `${m.name} · ${m.placeLine}` : m.name;
      tooltip.style.transform = `translate(${point.x + 14}px, ${point.y + 14}px)`;
      tooltip.hidden = false;
    },
    onError({ kind, error }) {
      console.warn('[map]', kind, error);
      if (notices.has('no-data')) return;
      if (kind === 'labels') return; // a missing label font range is cosmetic
      if (!navigator.onLine) return showOffline();
      notices.show('tiles', {
        tone: 'danger',
        text: 'Some map data didn’t load.',
        action: { label: 'Try again', onClick: () => { notices.hide('tiles'); rm.retry(); } },
      });
    },
  });

  const projectionToggle = createProjectionToggle($('#projection-toggle'), { value: projection, onChange: (v) => rm.setProjection(v) });
  const mapDisplay = new MapDisplayControl({ value: display, onChange: (v) => { rm.setDisplay(v); if (!v.places) cityPopup.close(); } });
  rm.addControl(mapDisplay);

  // ---------- tap a city on the map: popup with Add / Remove (D35) ----------
  const regionOf = (rid) => state.meta?.regions?.[rid];
  const cityPopup = createCityPopup(rm.map, {
    describe(city) {
      const r = regionOf(city.regionId);
      const country = r ? state.meta.countries?.[r.cc]?.name ?? r.cc : '';
      const regionName = r?.name ?? city.regionId;
      return { placeLine: country && country !== regionName ? `${regionName} · ${country}` : regionName };
    },
    isVisited: (cityId) => state.store?.has(cityId) ?? false,
    onAdd: (city) => addCity({ ...city, countryIso: regionOf(city.regionId)?.cc ?? city.regionId.split('-')[0] }, { fly: false, source: 'map' }),
    onRemove: (city) => removeCity(city.cityId),
  });

  // ---------- visited cities: the device store is the source of truth ----------
  const index = createSearchIndex();
  const placeSearch = createPlaceSearch({ index, loadMeta: () => ensureMeta() });
  const counter = $('#counter');
  function renderCounter() {
    const n = visits().length;
    counter.hidden = n === 0;
    phone.setEmpty(Boolean(state.store) && n === 0);
    if (!n) { nav.setTotals(null); return; }
    const s = stats(visits(), state.meta?.countries ?? null);
    nav.setTotals([{ value: formatNumber(s.countries), label: s.countries === 1 ? 'country' : 'countries' },
                   { value: formatNumber(s.regions), label: s.regions === 1 ? 'region' : 'regions' },
                   { value: formatNumber(s.cities), label: s.cities === 1 ? 'city' : 'cities' }]);
    const line = countsLine(s);
    // On a phone only the regions, as a button on the map (D99).
    if (PHONE.matches) counter.replaceChildren(el('b', { text: formatNumber(s.regions) }), s.regions === 1 ? ' region' : ' regions');
    else counter.textContent = line;
    counter.setAttribute('aria-label', `${line}. Open your stats`);
  }
  function renderVisits() {
    renderCounter();
    const visited = deriveVisited(visits());
    rm.setVisited({ regions: regionSteps(visited), countries: [...visited.countries.keys()], cities: visits() });
    if (state.selected) card.update(cardModel(state.selected));
    search.refresh();
    cityPopup.refresh();
  }

  async function removeCity(cityId) {
    const visit = await state.store?.remove(cityId);
    if (!visit) return;
    toast.show(`Removed ${visit.name}`, { label: 'Undo', onClick: () => state.store.restore(visit) });
  }

  async function addCity(s, { fly = true, source = 'search' } = {}) {
    if (fly) rm.flyTo(s);
    if (!state.store) return;
    try {
      const { added, visit } = await state.store.add(s, { source });
      if (!added) { toast.show(`${s.name} is already on your list`); return; }
      toast.show(`Added ${visit.name}`, {
        label: 'Undo',
        onClick: async () => { await state.store.remove(visit.cityId); toast.show(`Removed ${visit.name}`); },
      });
    } catch (err) {
      console.warn('[store]', err);
      notices.show('save', { tone: 'danger', text: `${s.name} couldn’t be saved on this device. Is the storage full?` });
    }
  }

  const search = createSearchBox($('#search'), {
    index: placeSearch,
    isVisited: (cityId) => state.store?.has(cityId) ?? false,
    onPick: pickPlace,
    hotkey: () => router.current?.name === 'map',
    keepOpen: () => PHONE.matches,
  });

  /** Picked in the search, or an idea on the phone's search sheet, which opens from every section. */
  function pickPlace(s) {
    phone.closeAdd();
    const show = () => (s.cityId ? addCity(s, { source: 'search' }) : openPlace(s));
    if (router.current.name === 'map') show();
    else if (s.cityId && s.countryIso === router.current.country) addCity(s, { fly: false, source: 'search' });   // its own page shows it
    else onMap(show);
  }

  const phone = createPhone({
    rm, search, projection: projectionToggle, display: mapDisplay, visits, getMeta: () => state.meta, onPick: pickPlace,
    country: () => router.current?.country ?? visits().at(-1)?.countryIso ?? null,
    countryCities: (cc) => ensureMeta().then(() => placeSearch.countryCities(cc)),
  });
  PHONE.addEventListener('change', renderCounter);
  const regionSheet = createRegionSheet({ onClose: () => regionSheet.hide() });

  /** A region, country or area picked in the search: go there and offer its cities. Nothing is saved (D90). */
  function openPlace(p) {
    const cc = p.kind === 'country' && p.id;
    const only = cc && state.meta.countries[cc].regions === 1 && Object.entries(state.meta.regions).find(([, r]) => r.cc === cc && !r.noCities)?.[0];
    const rid = only || p.regionId;
    const id = p.kind === 'area' ? `area:${p.id}` : cc && !only ? `country:${cc}` : rid;
    cityPopup.close();
    rm.select(rid);
    state.selected = id;
    openCard(id);
    const box = p.kind === 'area' ? { bbox: placeSearch.area(p.id).bbox } : cc ? state.meta.countries[cc] : state.meta.regions[rid];
    // On a phone the card covers the lower part of the map.
    rm.showPlace(box, { animate: true, covered: phone.covered() });
  }

  // The device store. On the map it opens after the first frame (saved cities are drawn on top
  // of an already visible map); Stats and Profile open it straight away. Opened once.
  let storeReady = null;
  const ensureStore = () => storeReady ??= openStorage().then(async (storage) => {
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel('region-tracker') : null;
    const store = createVisitsStore({ storage, dataVersion: DATA_VERSION, findCity: index.findCity, channel });
    const profile = createProfileStore({ storage, channel });
    let theme = themeHint();
    profile.subscribe((p) => {
      if (p.theme === theme) return;
      theme = p.theme;
      applyTheme(theme);
      rm.setTheme(readMapTokens());
    });
    await profile.init().catch((err) => console.warn('[profile] using defaults', err));
    state.profile = profile;
    store.subscribe(renderVisits);
    await store.init().catch((err) => console.warn('[store] re-check after data update failed; will retry next visit', err));
    state.store = store;
    renderVisits();
    if (storage.kind === 'memory') {
      notices.show('storage', { tone: 'warning', text: 'This browser isn’t saving your cities (private browsing?). They’ll be gone when you close the tab.' });
    }
    return store;
  }).catch((err) => {
    console.warn('[store]', err);
    notices.show('storage', { tone: 'danger', text: 'Your saved cities couldn’t be opened. Try reloading the page.' });
    throw err;
  });
  rm.map.once('load', () => ensureStore().catch(() => {}));
  // If the map can't load (offline, tiles failing), the saved cities still open.
  setTimeout(() => ensureStore().catch(() => {}), 4000);

  // ---------- names and labels: not needed for the first frame ----------
  let metaReady = null;
  const ensureMeta = () => metaReady ??= loadMeta().then((meta) => {
    state.meta = meta;
    notices.hide('meta');
    if (rm.map.loaded() || rm.map.isStyleLoaded()) rm.setLabels(meta);
    if (state.selected) card.update(cardModel(state.selected));
    renderCounter();
    return meta;
  }).catch((err) => {
    metaReady = null;   // let "Try again" (or the next screen) retry
    console.warn('[meta]', err);
    if (!notices.has('no-data')) {
      notices.show('meta', { tone: 'warning', text: 'Region names couldn’t load.', action: { label: 'Try again', onClick: () => ensureMeta().catch(() => {}) } });
    }
    throw err;
  });
  const fetchMeta = () => { ensureFlags(); return ensureMeta().catch(() => {}); };
  // Flags load beside the names but never hold them up (D64).
  let flagsReady = null;
  const ensureFlags = () => flagsReady ??= loadFlags().then((flags) => {
    state.flags = flags;
    if (state.selected) card.update(cardModel(state.selected));
    return flags;
  }).catch((err) => {
    console.warn('[flags]', err);   // no flag list: cards show no flag, nothing waits for it
    return null;
  });
  rm.map.once('load', () => { if (state.meta) rm.setLabels(state.meta); else fetchMeta(); });

  // Local development: if the data was never built, say exactly how to fix it.
  if (import.meta.env.DEV) {
    fetch(dataUrl('manifest.json'), { method: 'HEAD' }).then((res) => {
      if (res.ok) return;
      notices.hide('tiles');
      notices.hide('meta');
      notices.show('no-data', { tone: 'danger', text: 'Map data isn’t in this project folder yet. The terminal running “npm run dev” shows which folder it’s using. In that folder, run pipeline/run_all.sh (about 20 minutes, once), then reload.' });
    }).catch(() => {});
  }

  // Theme follows the device; repaint the map with the matching tokens.
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => rm.setTheme(readMapTokens()));

  // Connection status.
  function showOffline() {
    notices.show('offline', { tone: 'warning', text: 'You’re offline. The map will finish loading when you’re back online.' });
  }
  addEventListener('offline', showOffline);
  addEventListener('online', () => {
    notices.hide('offline');
    notices.hide('tiles');
    rm.retry();
    if (!state.meta) fetchMeta();
  });
  if (!navigator.onLine) showOffline();

  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || router.current?.name !== 'map') return;
    if (cityPopup.city) cityPopup.close();
    else if (card.open) closeCard();
  });

  // ---------- sections: Map · Places · Stats · Profile (D49, D88) ----------
  let mapLoaded = false;
  rm.map.once('load', () => { mapLoaded = true; });
  const selectRegion = (rid) => { rm.select(rid); state.selected = rid; openCard(rid); };
  /** Go to the map and do something there, once it can. */
  function onMap(show) {
    router.go('/');
    // Not map.isStyleLoaded(): that is briefly false while tiles load, long after the one 'load' event.
    if (mapLoaded) show(); else rm.map.once('load', show);
  }
  const views = {};
  const openedAt = new Date().toISOString();     // a region is "new" until the app is opened again
  const viewRoots = { places: $('#view-places'), stats: $('#view-stats'), profile: $('#view-profile') };
  const loaders = {
    stats: () => import('./views/stats-view.js').then(({ createStatsView }) => createStatsView(viewRoots.stats, {
      store: state.store, getMeta: () => state.meta, metaReady: ensureMeta, getUnits: () => state.profile?.profile.units ?? 'km',
      /** Back to the map, with the search box ready. */
      addCity() { if (PHONE.matches) return phone.openAdd(); router.go('/'); closeCard(); $('#search-input').focus(); },
    })),
    places: () => import('./views/places-view.js').then(({ createPlacesView }) => createPlacesView(viewRoots.places, {
      store: state.store, getMeta: () => state.meta, metaReady: ensureMeta, getFlags: () => state.flags, flagsReady: ensureFlags, toast,
      getUnits: () => state.profile?.profile.units ?? 'km',
      showOnMap(v) { onMap(() => { rm.flyTo(v, { covered: phone.covered() }); selectRegion(v.regionId); }); },
      showRegion(rid) { onMap(() => { rm.showPlace(state.meta.regions[rid], { covered: phone.covered() }); selectRegion(rid); }); },
      regionSheet,
      addCity: (city) => addCity(city, { fly: false, source: 'map' }), removeCity, openedAt,
      openCountry(cc) { router.go(`/places/${cc}`); },
      /** The country on the map, with the search box ready for a city there. */
      addCityIn(cc) { onMap(() => { closeCard(); rm.showPlace(state.meta.countries[cc]); }); $('#search-input').focus(); },
    })),
    profile: () => import('./views/profile-view.js').then(({ createProfileView }) => createProfileView(viewRoots.profile, {
      store: state.store, profile: state.profile, index, getMeta: () => state.meta, metaReady: ensureMeta,
      getFlags: () => state.flags, flagsReady: ensureFlags, toast, appVersion: APP_VERSION,
    })),
  };
  const mapOnly = [$('#map-area')];
  let routeSeq = 0;

  async function showRoute(route, previous) {
    const seq = ++routeSeq;
    phone.closeAdd();
    if (route.name !== 'map' && PHONE.matches) closeCard();      // a sheet belongs to its own screen
    document.body.dataset.route = route.name;
    nav.setSection(route.name);
    const isMap = route.name === 'map';
    for (const node of mapOnly) node.inert = !isMap;
    for (const [name, v] of Object.entries(views)) if (name !== route.name) v.hide();
    if (isMap) {
      for (const r of Object.values(viewRoots)) r.hidden = true;
      document.title = 'Utmark';
      if (previous && previous.name !== 'map') rm.map.resize();
      return;
    }
    cityPopup.close();
    search.close();
    tooltip.hidden = true;
    // A screen needs the saved cities; its code loads only when first opened.
    try {
      await ensureStore();
      views[route.name] ??= await loaders[route.name]();
    } catch (err) {
      console.warn('[view]', err);
      if (seq === routeSeq) notices.show('view', { tone: 'danger', text: 'This page couldn’t open. Check your connection and try again.', action: { label: 'Try again', onClick: () => { notices.hide('view'); showRoute(route, previous); } } });
      return;
    }
    if (seq !== routeSeq) return;           // the user already moved on
    notices.hide('view');
    for (const [name, r] of Object.entries(viewRoots)) if (name !== route.name) r.hidden = true;
    views[route.name].show(route);
    if (previous) views[route.name].focus(); // keyboard and screen-reader users land on the new heading
    if (!state.meta) fetchMeta();
  }
  const router = createRouter(showRoute);
  router.start();

  // For troubleshooting from the browser console: regionTracker.map, regionTracker.state, regionTracker.router
  window.regionTracker = { map: rm.map, state, router };
}
