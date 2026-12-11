/**
 * regional.js — the "Regional" map page.
 *
 * IntelliStar 1 shows a map of the area around the selected city with the
 * neighbouring towns and their current temperatures. We keep that idea but
 * stay keyless: an Esri dark basemap (same tiles as the radar) plus DOM markers
 * built from the data the show already fetches.
 */

import { ensureLeaflet } from './radar.js';

const BASE_TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ATTRIB = 'Tiles &copy; <a href="https://www.esri.com/">Esri</a> · &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

let map = null;
let markerLayer = null;
let data = { points: [] };
let lang = 'id';

function container() {
  return document.getElementById('regional-container');
}

function fallback(show) {
  const el = document.getElementById('regional-fallback');
  if (el) el.hidden = !show;
}

function pinHtml(point) {
  const classes = point.center ? 'regional-pin is-center' : 'regional-pin';
  return `<div class="${classes}"><span class="regional-temp">${point.temp}</span>`
    + `<img src="assets/icons/conditions/${point.icon}.svg" alt="" /></div>`;
}

function draw() {
  if (!map || !window.L) return;
  const L = window.L;
  if (markerLayer) markerLayer.remove();
  markerLayer = L.layerGroup().addTo(map);

  for (const point of data.points) {
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) continue;
    const icon = L.divIcon({
      className: 'regional-marker',
      html: `${pinHtml(point)}<span class="regional-name">${point.name}</span>`,
      iconSize: point.center ? [180, 96] : [160, 92],
      iconAnchor: point.center ? [90, 60] : [80, 58],
    });
    L.marker([point.lat, point.lon], { icon, keyboard: false, title: point.name }).addTo(markerLayer);
  }

  if (data.points.length > 1) {
    const bounds = L.latLngBounds(data.points.map((p) => [p.lat, p.lon]));
    map.fitBounds(bounds.pad(0.45), { animate: false });
  } else if (data.points.length === 1) {
    map.setView([data.points[0].lat, data.points[0].lon], 7, { animate: false });
  }
}

export const Regional = {
  /** Feed the page the model built by buildRegionalModel(). */
  setData(model, nextLang) {
    data = model || { points: [] };
    lang = nextLang || 'id';
    if (map) draw();
  },

  /** Build/refresh the map for the regional page. */
  async show() {
    const el = container();
    if (!el) return;
    fallback(false);
    try {
      const L = await ensureLeaflet();
      if (!map) {
        el.innerHTML = '';
        map = L.map(el, {
          zoomControl: false,
          attributionControl: false,
          dragging: false,
          scrollWheelZoom: false,
          doubleClickZoom: false,
          boxZoom: false,
          keyboard: false,
          zoomSnap: 0.5,
        });
        L.tileLayer(BASE_TILE, { maxZoom: 8, attribution: ATTRIB }).addTo(map);
      }
      draw();
      // Leaflet needs a nudge when the page was hidden while it was created.
      setTimeout(() => map && map.invalidateSize(), 60);
      if (!data.points.length) fallback(true);
    } catch (error) {
      console.warn('[IntelliStar] regional map unavailable', error);
      fallback(true);
    }
  },

  hide() {},

  reset() {
    if (markerLayer) markerLayer.remove();
    markerLayer = null;
  },
};
