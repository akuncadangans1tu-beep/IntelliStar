/**
 * mappicker.js — choose a location by pointing at a map.
 *
 * Typing needs a keyboard and the right spelling; "use my location" needs a
 * permission the browser may refuse or a device that may not know where it is
 * (a desktop with the system location service off reports "denied" even when
 * the site is allowed). A map needs neither, so the setup screen offers one:
 * click anywhere, drag the pin, and the place name fills itself in.
 *
 * The basemap is the same key-less Esri canvas the radar pages use, and Leaflet
 * is the copy already vendored in `vendor/leaflet` — `radar.js` injects it on
 * first use, so nothing extra is downloaded until the picker is opened. When the
 * reverse geocoder is unreachable the pin still means something: the coordinates
 * themselves become the place name, because the forecast only needs lat/lon.
 */

import { reversePlace } from './api.js';
import { nearbyPlaces } from './places.js';
import { ensureLeaflet } from './radar.js';
import { t } from './i18n.js';

const BASE_TILE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ATTRIB =
  'Tiles &copy; <a href="https://www.esri.com/">Esri</a> — Esri, HERE, Garmin, '
  + '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const START_ZOOM = 9;
const WORLD_ZOOM = 2;
const LOOKUP_DELAY = 320;
/** Only borrow a name from the built-in list when it is really this close. */
const NEARBY_KM = 45;

/** The open picker, so a second click reuses it instead of stacking maps. */
let session = null;
/** The dialog's controls are wired once, on the first open. */
let wired = false;

function wireHandlers() {
  if (wired) return;
  const dialog = byId('map-picker');
  if (!dialog) return;
  wired = true;
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-map-close]')) session?.close(null);
  });
  byId('map-picker-close')?.addEventListener('click', () => session?.close(null));
  byId('map-picker-cancel')?.addEventListener('click', () => session?.close(null));
  byId('map-picker-use')?.addEventListener('click', () => session?.confirm());
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !session) return;
      event.stopPropagation();
      session.close(null);
    },
    true,
  );
}

function byId(id) {
  return document.getElementById(id);
}

/** 2.990°S 104.756°E — readable, unambiguous, and fine as a place name. */
export function formatCoords(lat, lon) {
  const ns = lat < 0 ? 'S' : 'N';
  const ew = lon < 0 ? 'W' : 'E';
  return `${Math.abs(lat).toFixed(3)}°${ns} ${Math.abs(lon).toFixed(3)}°${ew}`;
}

/**
 * Turn a point into a place object. The reverse geocoder gives the real name;
 * offline, the nearest built-in city within 45 km is good enough; otherwise the
 * coordinates stand in.
 */
export async function describePoint(lat, lon, lang = 'id') {
  const coords = formatCoords(lat, lon);
  const base = { id: `map-${lat.toFixed(4)}-${lon.toFixed(4)}`, lat, lon, coords };
  try {
    const place = await reversePlace(lat, lon, lang);
    return { ...place, ...base, name: place.name || coords, region: place.region || '' };
  } catch {
    /* Offline, rate limited, or blocked: fall through to the built-in list. */
  }
  const [near] = nearbyPlaces(lat, lon, NEARBY_KM, 1);
  if (near) {
    return {
      ...base,
      name: near.name,
      region: near.region || '',
      country: near.country || '',
      countryCode: near.countryCode || '',
      timezone: '',
    };
  }
  return { ...base, name: coords, region: '', country: '', countryCode: '', timezone: '' };
}

function setReadout(name, coords) {
  const nameEl = byId('map-picker-name');
  const coordsEl = byId('map-picker-coords');
  if (nameEl) nameEl.textContent = name || '—';
  if (coordsEl) coordsEl.textContent = coords || '';
}

function setUseEnabled(enabled) {
  const button = byId('map-picker-use');
  if (button) button.disabled = !enabled;
}

/**
 * Open the picker. Resolves with a place object when the user confirms a spot,
 * or `null` when they close it — cancelling must never move the broadcast.
 *
 * @param {{lat?: number, lon?: number, lang?: string}} options
 * @returns {Promise<object|null>}
 */
export function openMapPicker(options = {}) {
  if (session) return session.promise;
  if (typeof document === 'undefined') return Promise.resolve(null);

  const dialog = byId('map-picker');
  const canvas = byId('map-picker-canvas');
  const trigger = byId('map-btn');
  if (!dialog || !canvas) return Promise.resolve(null);

  const lang = options.lang || 'id';
  const hasStart = Number.isFinite(options.lat) && Number.isFinite(options.lon);
  const lat = hasStart ? Number(options.lat) : 0;
  const lon = hasStart ? Number(options.lon) : 0;

  const state = {
    map: null,
    marker: null,
    point: null,
    place: null,
    lookup: 0,
    closed: false,
    busy: false,
    resolve: null,
    promise: null,
    close: null,
    confirm: null,
  };
  state.promise = new Promise((resolve) => {
    state.resolve = resolve;
  });
  session = state;

  wireHandlers();

  dialog.hidden = false;
  trigger?.setAttribute('aria-expanded', 'true');
  setUseEnabled(false);
  setReadout(t(lang, 'setup.mapLooking'), formatCoords(lat, lon));

  function close(place) {
    if (state.closed) return;
    state.closed = true;
    session = null;
    try {
      state.map?.remove();
    } catch {
      /* already torn down */
    }
    state.map = null;
    state.marker = null;
    dialog.hidden = true;
    trigger?.setAttribute('aria-expanded', 'false');
    trigger?.classList.remove('is-hinted');
    trigger?.focus?.({ preventScroll: true });
    state.resolve(place || null);
  }

  /** Ask the geocoder for the name of the current pin. */
  async function lookupPoint() {
    if (!state.point) return;
    const { lat: pinLat, lon: pinLon } = state.point;
    const seq = ++state.lookup;
    setReadout(t(lang, 'setup.mapLooking'), formatCoords(pinLat, pinLon));
    const place = await describePoint(pinLat, pinLon, lang);
    if (state.closed || seq !== state.lookup) return; // superseded or closed
    state.place = place;
    setReadout(place.name, place.coords);
  }

  function placePin(pinLat, pinLon, { pan = false } = {}) {
    const L = window.L;
    if (!L || !state.map) return;
    if (!state.marker) {
      state.marker = L.marker([pinLat, pinLon], { draggable: true, keyboard: false }).addTo(state.map);
      state.marker.on('dragend', () => {
        const { lat: mLat, lng: mLon } = state.marker.getLatLng();
        state.point = { lat: mLat, lon: mLon };
        state.place = null;
        lookupPoint();
      });
    } else {
      state.marker.setLatLng([pinLat, pinLon]);
    }
    if (pan) state.map.panTo([pinLat, pinLon]);
    state.point = { lat: pinLat, lon: pinLon };
    state.place = null;
    setUseEnabled(true);
    lookupPoint();
  }

  /** Nothing selected yet: look the point up first, then hand it back. */
  async function confirm() {
    if (state.busy) return;
    if (state.place?.name) {
      close(state.place);
      return;
    }
    if (!state.point) return;
    state.busy = true;
    const place = await describePoint(state.point.lat, state.point.lon, lang);
    state.busy = false;
    if (!state.closed) close(place);
  }

  // The buttons are part of the page, so they outlive any one opening: the
  // handlers below are attached once and act on whatever session is open now.
  state.close = close;
  state.confirm = confirm;

  ensureLeaflet()
    .then((L) => {
      if (state.closed) return;
      const map = L.map(canvas, {
        center: [lat, lon],
        zoom: hasStart ? START_ZOOM : WORLD_ZOOM,
        worldCopyJump: true,
      });
      state.map = map;
      L.tileLayer(BASE_TILE, { maxZoom: 12, attribution: ATTRIB }).addTo(map);
      map.on('click', (event) => placePin(event.latlng.lat, event.latlng.lng));
      // The dialog was hidden when the page loaded, so Leaflet measured a
      // zero-size container; tell it the real size now that it is on screen.
      map.invalidateSize();
      if (hasStart) placePin(lat, lon);
      else setReadout('', '');
      setTimeout(() => map.invalidateSize(), 120);
    })
    .catch(() => {
      if (state.closed) return;
      setReadout(t(lang, 'setup.mapNoLeaflet'), '');
    });

  return state.promise;
}
