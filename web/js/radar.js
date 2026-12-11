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

const BASE_TILE = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const BASE_ATTRIB = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a> · Radar <a href="https://www.rainviewer.com/">RainViewer</a>';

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

function containerFor(kind) {
  return document.getElementById(kind === 'zoom' ? 'zoomed-radar-container' : 'radar-container');
}

function fallbackFor(kind) {
  if (kind !== 'main') return;
  const fallback = document.getElementById('radar-fallback');
  const text = document.getElementById('radar-fallback-text');
  if (fallback) fallback.hidden = false;
  if (text) text.textContent = t(location.lang, 'radar.unavailable');
  setStatus('');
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
    zoomControl: true,
    attributionControl: true,
    zoomSnap: 0.5,
    minZoom: 3,
    maxZoom: 11,
    worldCopyJump: true,
  }).setView([location.lat, location.lon], kind === 'zoom' ? 10 : 8);

  window.L.tileLayer(BASE_TILE, {
    subdomains: 'abcd',
    maxZoom: 19,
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
  layers[kind] = frames.map((frame, index) => {
    const layer = window.L.tileLayer(frame.url, {
      opacity: 0,
      zIndex: 30,
      maxNativeZoom: 10,
      maxZoom: 12,
      attribution: '',
    });
    layer.addTo(map);
    if (index === frames.length - 1) layer.setOpacity(0.72);
    return layer;
  });
}

async function loadLayers() {
  if (!framesReady) {
    framesReady = fetchRadarFrames();
  }
  try {
    const frames = await framesReady;
    if (!frames.length) throw new Error('no radar frames');
    buildRadarLayers('main', frames);
    buildRadarLayers('zoom', frames);
    startAnimation(frames);
  } catch (error) {
    console.warn('[IntelliStar] radar frames unavailable', error);
    setStatus(t(location.lang, 'radar.statusUnavailable'));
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
  activeFrame = frames.length - 1;
  frameTimer = setInterval(() => {
    if (!activeKind) return;
    const list = layers[activeKind];
    if (!list.length) return;
    list[activeFrame]?.setOpacity(0);
    activeFrame = (activeFrame + 1) % list.length;
    list[activeFrame]?.setOpacity(0.72);
    const time = frames[activeFrame]?.time;
    setStatus(time ? t(location.lang, 'radar.frame', { time: formatFrameTime(time) }) : '');
  }, 700);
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
    const map = createMap(kind);
    if (!map) {
      fallbackFor(kind);
      return;
    }
    document.getElementById('radar-fallback')?.setAttribute('hidden', '');
    map.invalidateSize();
    map.setView([location.lat, location.lon], kind === 'zoom' ? 10 : 8);
    if (!layers[kind].length) {
      setStatus(t(location.lang, 'radar.loading'));
      await loadLayers();
    } else {
      setStatus('');
    }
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
