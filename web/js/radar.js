/**
 * radar.js — global precipitation radar on Leaflet.
 *
 * The original emulator embedded the US-only NWS radar iframe. This module
 * uses RainViewer's free global composite tiles over a CARTO/OpenStreetMap
 * basemap, so the radar page works for any location on Earth. If tiles cannot
 * be loaded the page falls back to a styled "radar unavailable" panel and the
 * rest of the forecast continues.
 */

import { fetchRadarFrames } from './api.js';
import { t } from './i18n.js';
import { radarQuality } from './perf.js';

/**
 * RainViewer's free tile cache only renders radar up to zoom 7; deeper levels
 * come back as "Zoom Level Not Supported" placeholder tiles. Capping the
 * native zoom makes Leaflet upscale the last good tiles instead.
 */
export const RADAR_NATIVE_MAX_ZOOM = 7;

const LEAFLET_URL = 'vendor/leaflet/leaflet.js';
/**
 * CARTO's raster basemaps started returning "API KEY REQUIRED" watermark tiles
 * in 2026, and OSM's tile servers now block many browser requests, so the
 * basemap uses Esri's public (key-less) dark canvas instead.
 */
const BASE_TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const BASE_ATTRIB = 'Tiles &copy; <a href="https://www.esri.com/">Esri</a> — Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Radar <a href="https://www.rainviewer.com/">RainViewer</a>';

const maps = {
  main: null,
  zoom: null,
};
let location = { lat: -2.99, lon: 104.75, offsetSeconds: 0, lang: 'id' };
let layers = { main: [], zoom: [] };
let framesReady = null;
let frameTimer = null;
let activeFrame = 0;
let activeKind = null;
let lite = false;
let leafletPromise = null;

/**
 * Leaflet is ~140 KB of JavaScript. It is only needed for the radar pages, so
 * it is injected on first use instead of blocking the setup screen.
 */
export function ensureLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletPromise) {
    leafletPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = LEAFLET_URL;
      script.async = true;
      script.onload = () => (window.L ? resolve(window.L) : reject(new Error('Leaflet missing')));
      script.onerror = () => reject(new Error('Leaflet failed to load'));
      document.head.appendChild(script);
      // If the file is blocked (CSP, captive portal, very slow link) the page
      // must fall back to the "radar unavailable" panel instead of hanging.
      setTimeout(() => reject(new Error('Leaflet load timeout')), 6000);
    }).catch((error) => {
      leafletPromise = null;
      throw error;
    });
  }
  return leafletPromise;
}

function viewZoom(kind) {
  // Radar tiles are native up to zoom 7; the zoomed page shows them enlarged.
  return kind === 'zoom' ? 9 : RADAR_NATIVE_MAX_ZOOM;
}

function containerFor(kind) {
  return document.getElementById(kind === 'zoom' ? 'zoomed-radar-container' : 'radar-container');
}

function fallbackFor(kind) {
  if (kind === 'main') {
    const fallback = document.getElementById('radar-fallback');
    const text = document.getElementById('radar-fallback-text');
    if (fallback) fallback.hidden = false;
    if (text) text.textContent = t(location.lang, 'radar.unavailable');
  }
  // The zoomed page has no fallback panel of its own, so at least say why the
  // map is empty instead of leaving "loading" on screen forever.
  setStatus(t(location.lang, 'radar.statusUnavailable'));
}

function setStatus(text) {
  const status = document.getElementById('radar-status');
  if (status) status.textContent = text || '';
}

function pinIcon() {
  return window.L.divIcon({
    className: 'radar-marker',
    html: '<div class="radar-pin"><span></span></div>',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

function createMap(kind) {
  const container = containerFor(kind);
  if (!container || !window.L || maps[kind]) return maps[kind];

  const map = window.L.map(container, {
    // This map *is* the picture on air: a zoom widget would be printed into the
    // broadcast (and into every recording) as if it were part of the forecast.
    zoomControl: false,
    attributionControl: true,
    zoomSnap: 0.5,
    minZoom: 2,
    maxZoom: RADAR_NATIVE_MAX_ZOOM + 3,
    worldCopyJump: true,
    preferCanvas: true,
    zoomAnimation: !lite,
    fadeAnimation: !lite,
    markerZoomAnimation: !lite,
    updateWhenIdle: true,
  }).setView([location.lat, location.lon], viewZoom(kind));

  window.L.tileLayer(BASE_TILE, {
    maxNativeZoom: 16,
    maxZoom: 19,
    updateWhenIdle: true,
    keepBuffer: 1,
    detectRetina: false,
    attribution: BASE_ATTRIB,
  }).addTo(map);

  map.attributionControl.setPrefix(false);

  // Range ring and location marker.
  window.L.circle([location.lat, location.lon], {
    radius: 60000,
    color: '#6fc6ff',
    weight: 1,
    opacity: 0.35,
    fill: false,
    dashArray: '4 6',
  }).addTo(map);

  window.L.marker([location.lat, location.lon], { icon: pinIcon(), interactive: false }).addTo(map);

  let tileErrors = 0;
  map.on('tileerror', () => {
    tileErrors += 1;
    if (tileErrors > 6) fallbackFor(kind);
  });

  maps[kind] = map;
  return map;
}

function buildRadarLayers(kind, frames) {
  const map = maps[kind];
  if (!map || !frames.length) return;
  for (const layer of layers[kind]) {
    map.removeLayer(layer);
  }
  const { frames: frameBudget } = radarQuality(lite);
  const usable = frames.slice(-frameBudget);
  layers[kind] = usable.map((frame, index) => {
    const layer = window.L.tileLayer(frame.url, {
      opacity: 0,
      zIndex: 30,
      maxNativeZoom: RADAR_NATIVE_MAX_ZOOM,
      maxZoom: RADAR_NATIVE_MAX_ZOOM + 3,
      updateWhenIdle: true,
      keepBuffer: 1,
      attribution: '',
    });
    layer.addTo(map);
    if (index === usable.length - 1) layer.setOpacity(0.72);
    return layer;
  });
  activeFrame = usable.length - 1;
}

async function loadLayers() {
  if (!framesReady) {
    framesReady = fetchRadarFrames();
  }
  try {
    const frames = await framesReady;
    if (!frames.length) throw new Error('no radar frames');
    // Only build tiles for the map that is actually on screen; the other one
    // is built when its page comes up (saves memory on old devices).
    if (activeKind) buildRadarLayers(activeKind, frames);
    startAnimation(frames);
  } catch (error) {
    console.warn('[IntelliStar] radar frames unavailable', error);
    // Same notice as a dead tile server: the page used to keep its grey map
    // field and only whisper "unavailable" in the title bar, which reads as a
    // broken picture rather than a blocked connection.
    fallbackFor(activeKind === 'zoom' ? 'zoom' : 'main');
    framesReady = null;
  }
}

function formatFrameTime(unix) {
  const local = new Date((unix + (location.offsetSeconds || 0)) * 1000);
  const hh = String(local.getUTCHours()).padStart(2, '0');
  const mm = String(local.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function startAnimation(frames) {
  stopAnimation();
  const { frames: frameBudget, intervalMs } = radarQuality(lite);
  // buildRadarLayers() only draws the newest `frameBudget` frames, so keep the
  // timeline in the same order or the clock would drift out of sync.
  const usable = frames.slice(-frameBudget);
  activeFrame = usable.length - 1;
  frameTimer = setInterval(() => {
    if (!activeKind) return;
    const list = layers[activeKind];
    if (!list.length) return;
    list[activeFrame]?.setOpacity(0);
    activeFrame = (activeFrame + 1) % list.length;
    list[activeFrame]?.setOpacity(0.72);
    const time = usable[activeFrame]?.time;
    setStatus(time ? t(location.lang, 'radar.frame', { time: formatFrameTime(time) }) : '');
  }, intervalMs);
}

function stopAnimation() {
  if (frameTimer) clearInterval(frameTimer);
  frameTimer = null;
  setStatus('');
}

export const Radar = {
  setLocation({ lat, lon, offsetSeconds = 0, lang = 'id' }) {
    const changed = Math.abs((location.lat || 0) - lat) > 0.01 || Math.abs((location.lon || 0) - lon) > 0.01;
    location = { lat, lon, offsetSeconds, lang };
    if (changed) {
      Object.values(maps).forEach((map) => map && map.setView([lat, lon]));
      framesReady = null;
    }
  },

  async show(kind = 'main') {
    activeKind = kind;
    setStatus(t(location.lang, 'radar.loading'));
    try {
      await ensureLeaflet();
    } catch (error) {
      console.warn('[IntelliStar] Leaflet unavailable', error);
      fallbackFor(kind);
      return;
    }
    const map = createMap(kind);
    if (!map) {
      fallbackFor(kind);
      return;
    }
    document.getElementById('radar-fallback')?.setAttribute('hidden', '');
    map.invalidateSize();
    map.setView([location.lat, location.lon], viewZoom(kind));
    if (!layers[kind].length) {
      await loadLayers();
    } else {
      setStatus('');
    }
  },

  /** Switch animation budget (fewer frames, slower loop) at runtime. */
  setLite(value) {
    const next = Boolean(value);
    if (next === lite) return;
    lite = next;
    stopAnimation();
    framesReady = null;
    Object.keys(layers).forEach((kind) => {
      const map = maps[kind];
      if (!map) return;
      for (const layer of layers[kind]) map.removeLayer(layer);
      layers[kind] = [];
    });
  },

  hide() {
    activeKind = null;
    stopAnimation();
  },

  reset() {
    stopAnimation();
    Object.keys(maps).forEach((kind) => {
      if (maps[kind]) {
        maps[kind].remove();
        maps[kind] = null;
      }
      layers[kind] = [];
    });
    framesReady = null;
    document.getElementById('radar-fallback')?.setAttribute('hidden', '');
    setStatus('');
  },
};
