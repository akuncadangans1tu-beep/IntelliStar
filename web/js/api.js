/**
 * api.js — network access.
 *
 * The emulator talks to Open-Meteo directly from the browser (it is a free,
 * key-less, CORS-enabled API). If the browser cannot reach the internet, the
 * same request is attempted through the local Python server, which caches
 * responses. Callers fall back to `demo.js` when both fail.
 */

import { matchRegion, rankPlaces, searchLocalPlaces } from './places.js';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const REVERSE_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const PHOTON_URL = 'https://photon.komoot.io/api/';
const RADAR_URL = 'https://api.rainviewer.com/public/weather-maps.json';
const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const GEONAMES_URL = 'https://secure.geonames.org/searchJSON';
/** GeoNames is keyless but wants a username; "demo" works for light use. The
 *  server proxy can supply a real account via INTELLISTAR_GEONAMES_USER. */
export const GEONAMES_USER = 'demo';

const FORECAST_FIELDS = {
  current: [
    'temperature_2m',
    'relative_humidity_2m',
    'apparent_temperature',
    'is_day',
    'precipitation',
    'rain',
    'weather_code',
    'cloud_cover',
    'pressure_msl',
    'wind_speed_10m',
    'wind_direction_10m',
    'wind_gusts_10m',
  ],
  hourly: [
    'temperature_2m',
    'relative_humidity_2m',
    'dew_point_2m',
    'apparent_temperature',
    'precipitation_probability',
    'precipitation',
    'weather_code',
    // Without this the hourly strip cannot tell a 6 AM icon from a 10 PM one.
    'is_day',
    'visibility',
    'wind_speed_10m',
    'wind_gusts_10m',
    'pressure_msl',
  ],
  daily: [
    'weather_code',
    'temperature_2m_max',
    'temperature_2m_min',
    'apparent_temperature_max',
    'apparent_temperature_min',
    'sunrise',
    'sunset',
    'daylight_duration',
    'uv_index_max',
    'precipitation_sum',
    'precipitation_probability_max',
    'wind_speed_10m_max',
    'wind_direction_10m_dominant',
  ],
};

const DIRECT_TIMEOUT = 5500;
const PROXY_TIMEOUT = 8000;

/* The Python server exposes optional proxies under /api/*. They only exist
 * when the app is served by server.py. On static hosting (GitHub Pages) or when
 * the page is opened from disk, skip them so the app goes straight to the
 * demo fallback instead of firing requests that can only 404. */
const STATIC_HOSTING = (() => {
  if (typeof location === 'undefined' || !location.hostname) return true;
  if (location.protocol === 'file:') return true;
  return /(^|\.)(github\.io|pages\.dev|vercel\.app|netlify\.app)$/i.test(location.hostname);
})();
const PROXY_ENABLED = !STATIC_HOSTING;

export class ApiError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'ApiError';
    this.cause = cause;
  }
}

async function fetchJson(url, timeout = DIRECT_TIMEOUT, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      ...options,
    });
    if (!response.ok) throw new ApiError(`HTTP ${response.status}`);
    const data = await response.json();
    if (data && data.error) throw new ApiError(String(data.reason || data.error));
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(error?.message || 'network error', error);
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ *
 * Forecast
 * ------------------------------------------------------------------ */

export function buildForecastUrl(lat, lon) {
  const params = new URLSearchParams({
    latitude: Number(lat).toFixed(4),
    longitude: Number(lon).toFixed(4),
    current: FORECAST_FIELDS.current.join(','),
    hourly: FORECAST_FIELDS.hourly.join(','),
    daily: FORECAST_FIELDS.daily.join(','),
    timezone: 'auto',
    forecast_days: '8',
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    precipitation_unit: 'mm',
  });
  return `${FORECAST_URL}?${params.toString()}`;
}

/**
 * Fetch a raw forecast. Tries Open-Meteo directly, then the local proxy.
 * Returns null when every route fails (caller then falls back to demo data).
 */
export async function fetchForecastRaw(lat, lon) {
  try {
    const data = await fetchJson(buildForecastUrl(lat, lon), DIRECT_TIMEOUT);
    data._source = 'open-meteo';
    return data;
  } catch (directError) {
    if (!PROXY_ENABLED) return null;
    try {
      const params = new URLSearchParams({
        lat: String(lat),
        lon: String(lon),
        units: 'metric',
      });
      const data = await fetchJson(`/api/forecast?${params.toString()}`, PROXY_TIMEOUT);
      data._source = data.demo ? 'demo' : 'open-meteo-proxy';
      return data;
    } catch (proxyError) {
      console.warn('[IntelliStar] forecast unavailable', {
        directError,
        proxyError: PROXY_ENABLED ? proxyError : 'proxy disabled (static hosting)',
      });
      return null;
    }
  }
}

/* ------------------------------------------------------------------ *
 * Archive: the same day, a year ago
 * ------------------------------------------------------------------ */

/** The fields one archived day needs — no hourly series, no forecast. */
export const ARCHIVE_FIELDS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
];

/** `2025-12-11` → archive request for exactly that day. */
export function buildArchiveUrl(lat, lon, date) {
  const params = new URLSearchParams({
    latitude: Number(lat).toFixed(4),
    longitude: Number(lon).toFixed(4),
    start_date: date,
    end_date: date,
    daily: ARCHIVE_FIELDS.join(','),
    timezone: 'auto',
    temperature_unit: 'celsius',
    precipitation_unit: 'mm',
  });
  return `${ARCHIVE_URL}?${params.toString()}`;
}

/**
 * Fetch one archived day. Tries Open-Meteo directly, then the local proxy.
 * Returns null when both fail — the page then says so and the show goes on.
 */
export async function fetchArchiveRaw(lat, lon, date) {
  try {
    const data = await fetchJson(buildArchiveUrl(lat, lon, date), DIRECT_TIMEOUT);
    data._source = 'open-meteo-archive';
    return data;
  } catch (directError) {
    if (!PROXY_ENABLED) return null;
    try {
      const params = new URLSearchParams({
        lat: String(lat),
        lon: String(lon),
        date: String(date),
      });
      const data = await fetchJson(`/api/archive?${params.toString()}`, PROXY_TIMEOUT);
      data._source = 'open-meteo-archive-proxy';
      return data;
    } catch (proxyError) {
      console.warn('[IntelliStar] archive unavailable', {
        directError,
        proxyError: PROXY_ENABLED ? proxyError : 'proxy disabled (static hosting)',
      });
      return null;
    }
  }
}

/* ------------------------------------------------------------------ *
 * Geocoding
 * ------------------------------------------------------------------ */

function parseLatLon(query) {
  const match = String(query).trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

function normalizeOpenMeteoPlace(item, index) {
  return {
    id: `om-${item.id ?? index}`,
    name: item.name,
    region: [item.admin1, item.admin2].filter(Boolean).join(', '),
    country: item.country || '',
    countryCode: item.country_code || '',
    lat: item.latitude,
    lon: item.longitude,
    timezone: item.timezone || '',
    population: item.population || 0,
    featureCode: item.feature_code || '',
  };
}

/** Photon reports a coarse `type`; map it onto Open-Meteo's feature codes so
 *  the relevance ranking can treat capitals and provinces properly. */
function photonFeatureCode(props) {
  const type = String(props.type || '').toLowerCase();
  if (type === 'state') return 'ADM1';
  if (type === 'county') return 'ADM2';
  if (type === 'city') return 'PPLA';
  if (type === 'district') return 'PPLA2';
  if (type === 'country') return 'PCLI';
  return 'PPL';
}

function normalizePhotonPlace(feature, index) {
  const p = feature.properties || {};
  const [lon, lat] = feature.geometry?.coordinates || [];
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const name = p.name || p.city || p.county || p.state;
  if (!name) return null;
  return {
    id: `ph-${p.osm_id ?? index}`,
    name,
    region: [p.city && p.city !== name ? p.city : null, p.state, p.county]
      .filter(Boolean)
      .filter((value, i, arr) => arr.indexOf(value) === i)
      .join(', '),
    country: p.country || '',
    countryCode: (p.countrycode || '').toUpperCase(),
    lat,
    lon,
    timezone: '',
    population: 0,
    featureCode: photonFeatureCode(p),
  };
}

/** Map GeoNames feature codes onto the ranking vocabulary used elsewhere. */
export function geonamesFeatureCode(code) {
  const value = String(code || '').toUpperCase();
  if (value === 'PPLC') return 'PPLC';
  if (value === 'PPLA') return 'PPLA';
  if (value === 'PPLA2' || value === 'PPLA3' || value === 'PPLA4') return 'PPLA2';
  if (value === 'ADM1') return 'ADM1';
  if (value === 'PCLI') return 'PCLI';
  return 'PPL';
}

export function buildGeoNamesUrl(query, lang = 'id', username = GEONAMES_USER) {
  const params = new URLSearchParams({
    name_startsWith: String(query || '').trim(),
    maxRows: '10',
    featureClass: 'P',
    orderby: 'population',
    lang: lang === 'id' ? 'id' : 'en',
    username,
  });
  return `${GEONAMES_URL}?${params.toString()}`;
}

export function normalizeGeoNamesPlace(item, index = 0) {
  if (!item) return null;
  const lat = Number(item.lat);
  const lon = Number(item.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const name = item.name || item.toponymName;
  if (!name) return null;
  return {
    id: `gn-${item.geonameId ?? index}`,
    name,
    region: [item.adminName1, item.adminName2].filter(Boolean).join(', '),
    country: item.countryName || '',
    countryCode: (item.countryCode || '').toUpperCase(),
    lat,
    lon,
    timezone: '',
    population: Number(item.population) || 0,
    featureCode: geonamesFeatureCode(item.fcode),
    source: 'geonames',
  };
}

/** GeoNames place search (keyless, but rate limited per username). */
async function geocodeGeoNames(query, lang) {
  const data = await fetchJson(buildGeoNamesUrl(query, lang), DIRECT_TIMEOUT);
  return (data.geonames || [])
    .map(normalizeGeoNamesPlace)
    .filter(Boolean);
}

async function geocodeDirect(query, lang) {
  const url = `${GEOCODE_URL}?${new URLSearchParams({
    name: query,
    count: '8',
    language: lang,
    format: 'json',
  })}`;
  const data = await fetchJson(url, DIRECT_TIMEOUT);
  return (data.results || []).map(normalizeOpenMeteoPlace);
}

async function geocodePhoton(query, lang) {
  const url = `${PHOTON_URL}?${new URLSearchParams({
    q: query,
    limit: '8',
    lang,
  })}`;
  const data = await fetchJson(url, DIRECT_TIMEOUT);
  return (data.features || []).map(normalizePhotonPlace).filter(Boolean);
}

function mergePlaces(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const place of list) {
      if (!place) continue;
      const key = `${place.name}|${place.region}|${Math.round(place.lat * 100) / 100}|${Math.round(place.lon * 100) / 100}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(place);
    }
  }
  // Order is decided by rankPlaces() later: population alone is what made
  // "Arizona" resolve to a hamlet in El Salvador instead of the US state.
  return out;
}

/**
 * Search any place on Earth: city, district, address fragment, postal code or
 * "lat,lon". Returns an array of normalized places.
 */
export async function searchPlaces(query, lang = 'id') {
  const text = String(query || '').trim();
  if (text.length < 2) return [];

  const coords = parseLatLon(text);
  if (coords) {
    const place = await reversePlace(coords.lat, coords.lon, lang).catch(() => null);
    return [place || {
      id: 'coords',
      name: `${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)}`,
      region: '',
      country: '',
      countryCode: '',
      lat: coords.lat,
      lon: coords.lon,
      timezone: '',
      population: 0,
    }];
  }

  // Region names ("Arizona", "Jawa Barat", "AZ") resolve instantly and
  // correctly: the geocoders rank a same-named village abroad above the US
  // state, which is what made "Arizona" land in El Salvador.
  const region = matchRegion(text);
  if (region) return [region];

  // Exact match in the built-in list: no need to wait for the network.
  const exactLocal = searchLocalPlaces(text).filter(
    (place) => place.name.toLowerCase() === text.toLowerCase(),
  );
  if (exactLocal.length) return exactLocal;

  // Query the geocoders in parallel: GeoNames has the best worldwide coverage,
  // Open-Meteo is best for cities, Photon covers postal codes and addresses.
  const [directResult, photonResult, geonamesResult] = await Promise.allSettled([
    geocodeDirect(text, lang),
    geocodePhoton(text, lang),
    geocodeGeoNames(text, lang),
  ]);

  const direct = directResult.status === 'fulfilled' ? directResult.value : [];
  const photon = photonResult.status === 'fulfilled' ? photonResult.value : [];
  const geonames = geonamesResult.status === 'fulfilled' ? geonamesResult.value : [];
  const merged = mergePlaces(direct, geonames, photon);
  if (merged.length) return rankPlaces(merged, text).slice(0, 8);

  if (directResult.status === 'rejected') {
    console.warn('[IntelliStar] Open-Meteo geocoder failed', directResult.reason);
  }
  if (photonResult.status === 'rejected') {
    console.warn('[IntelliStar] Photon geocoder failed', photonResult.reason);
  }
  if (geonamesResult.status === 'rejected') {
    console.warn('[IntelliStar] GeoNames failed', geonamesResult.reason);
  }

  // Offline list first: instant results for major places.
  const local = searchLocalPlaces(text);
  if (local.length) return rankPlaces(mergePlaces(direct, local), text).slice(0, 8);

  // Next: the local proxy (useful when the browser network is restricted).
  // Static hosting has no proxy; the offline list is the only fallback there.
  if (!PROXY_ENABLED) return rankPlaces(mergePlaces(direct, local), text).slice(0, 8);
  try {
    const data = await fetchJson(`/api/geocode?${new URLSearchParams({ q: text, lang })}`, PROXY_TIMEOUT);
    if (Array.isArray(data.results) && data.results.length) {
      return rankPlaces(data.results, text).slice(0, 8);
    }
  } catch (error) {
    console.warn('[IntelliStar] geocode proxy failed', error);
  }

  return rankPlaces(mergePlaces(direct, local), text).slice(0, 8);
}

/**
 * Current air quality (Open-Meteo, keyless). Returns null when the service is
 * unreachable so the air page can say "unavailable" instead of breaking the
 * show.
 */
export async function fetchAirQuality(lat, lon) {
  const params = new URLSearchParams({
    latitude: Number(lat).toFixed(4),
    longitude: Number(lon).toFixed(4),
    current: 'us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide',
    timezone: 'auto',
  });
  try {
    const data = await fetchJson(`${AIR_URL}?${params.toString()}`, DIRECT_TIMEOUT);
    return data && data.current ? data : null;
  } catch (error) {
    console.warn('[IntelliStar] air quality unavailable', error);
    return null;
  }
}

/**
 * Nearby cities around a point (OpenStreetMap via Overpass, keyless).
 * Returns [] on failure — the caller falls back to the built-in place list.
 */
export async function fetchNearbyCities(lat, lon, { radiusKm = 350, limit = 6 } = {}) {
  const radius = Math.round(radiusKm * 1000);
  const query = `[out:json][timeout:8];node[place~"^(city|town)$"](around:${radius},${lat},${lon});out body ${limit * 4};`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!response.ok) throw new ApiError(`geonames ${response.status}`);
    const data = await response.json();
    const seen = new Set();
    return (data.elements || [])
      .filter((node) => node?.tags?.name && Number.isFinite(node.lat) && Number.isFinite(node.lon))
      .map((node) => ({
        name: node.tags.name,
        lat: Number(node.lat),
        lon: Number(node.lon),
        population: Number(node.tags.population) || 0,
      }))
      .filter((place) => {
        const key = place.name.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => b.population - a.population)
      .slice(0, limit);
  } catch (error) {
    console.warn('[IntelliStar] nearby cities unavailable', error);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Current conditions for several coordinates in one Open-Meteo request.
 * `points[0]` is the selected location, the rest are its neighbours.
 */
export async function fetchMultiPointCurrent(points) {
  if (!points.length) return [];
  const params = new URLSearchParams({
    latitude: points.map((point) => Number(point.lat).toFixed(4)).join(','),
    longitude: points.map((point) => Number(point.lon).toFixed(4)).join(','),
    current: 'temperature_2m,weather_code,is_day',
    timezone: 'auto',
  });
  try {
    const data = await fetchJson(`${FORECAST_URL}?${params.toString()}`, DIRECT_TIMEOUT);
    return Array.isArray(data) ? data : [data];
  } catch (error) {
    console.warn('[IntelliStar] regional forecast unavailable', error);
    return [];
  }
}

function placeFromReversePayload(data, lat, lon, prefix) {
  // Two shapes reach here: BigDataCloud's (`city`, `principalSubdivision`,
  // `countryName`) and our own server's already-normalised one (`name`,
  // `region`, `country`). Both are accepted so the fallback is invisible.
  const name = data.name || data.city || data.locality || data.principalSubdivision
    || data.countryName;
  if (!name) throw new ApiError('no reverse geocode result');
  const region = data.region !== undefined
    ? String(data.region)
    : [data.locality, data.principalSubdivision]
      .filter(Boolean)
      .filter((value, i, arr) => value !== name && arr.indexOf(value) === i)
      .join(', ');
  return {
    id: data.id || `${prefix}-${Number(data.lat ?? lat).toFixed(3)}-${Number(data.lon ?? lon).toFixed(3)}`,
    name,
    region,
    country: data.country || data.countryName || '',
    countryCode: data.countryCode || '',
    lat: Number(data.lat ?? lat),
    lon: Number(data.lon ?? lon),
    timezone: data.timezone || '',
    population: 0,
  };
}

/**
 * Place name for a point: the public service first, then our own server.
 *
 * The direct call is one request fewer when it works. It does not work on a
 * machine whose certificate store does not trust the chain (a proxy that
 * re-signs TLS, an outdated root store): the browser refuses with
 * `ERR_CERT_AUTHORITY_INVALID` and there is no permission to fix. The server
 * behind the page usually still trusts it, so the same lookup is repeated
 * same-origin before giving up.
 */
export async function reversePlace(lat, lon, lang = 'id') {
  const params = { latitude: String(lat), longitude: String(lon), localityLanguage: lang };
  let directError = null;
  try {
    const data = await fetchJson(`${REVERSE_URL}?${new URLSearchParams(params)}`, DIRECT_TIMEOUT);
    return placeFromReversePayload(data, lat, lon, 'geo');
  } catch (error) {
    directError = error;
  }
  if (!PROXY_ENABLED) throw directError;
  try {
    const query = new URLSearchParams({ lat: String(lat), lon: String(lon), lang });
    const data = await fetchJson(`/api/reverse?${query}`, PROXY_TIMEOUT);
    return placeFromReversePayload(data, lat, lon, 'geo');
  } catch (proxyError) {
    console.warn('[IntelliStar] reverse geocode unavailable', { directError, proxyError });
    throw mergeApiError(proxyError, directError);
  }
}

/** Keep whichever error explains more (the proxy one when it exists). */
function mergeApiError(primary, secondary) {
  if (primary instanceof ApiError) {
    primary.cause = primary.cause || secondary;
    return primary;
  }
  return new ApiError('reverse geocode unavailable', primary || secondary);
}

/**
 * City from the connection itself, with no coordinates and no permission.
 *
 * The only thing left when a device grants the site permission but has no
 * location provider (desktop with the system location service off, a VM, a
 * kiosk): the browser keeps returning "timeout" or "denied" no matter how often
 * the user allows it.
 *
 * Two routes, in this order:
 *   1. `/api/iplocate` on our own server. Same origin, so no CORS and — the
 *      reason this exists — no certificate chain for the browser to trust. A
 *      TLS-inspecting proxy makes every public host fail with
 *      ERR_CERT_AUTHORITY_INVALID while the server behind it still gets through.
 *   2. BigDataCloud's key-less lookup, in case the page is served statically.
 *
 * The estimate is deliberately labelled as such by the caller.
 */
export async function networkPlace(lang = 'id') {
  const errors = [];
  if (PROXY_ENABLED) {
    try {
      const data = await fetchJson(
        `/api/iplocate?${new URLSearchParams({ lang })}`,
        PROXY_TIMEOUT,
      );
      const place = placeFromIpPayload(data, lang);
      if (place) return place;
    } catch (error) {
      errors.push(error);
    }
  }
  try {
    const url = `${REVERSE_URL}?${new URLSearchParams({ localityLanguage: lang })}`;
    const data = await fetchJson(url, DIRECT_TIMEOUT);
    const place = placeFromIpPayload({ ...data, source: 'bigdatacloud' }, lang);
    if (place) return place;
  } catch (error) {
    errors.push(error);
  }
  throw errors[0] instanceof ApiError
    ? errors[0]
    : new ApiError('no network location', errors[errors.length - 1]);
}

/** Normalise an IP-lookup payload (ours or BigDataCloud's) into a place. */
function placeFromIpPayload(data, lang) {
  if (!data || typeof data !== 'object') return null;
  const lat = Number(data.lat ?? data.latitude);
  const lon = Number(data.lon ?? data.longitude);
  const name = data.name || data.city || data.locality || data.principalSubdivision;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !name) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const region = (data.region || [data.locality, data.principalSubdivision].filter(Boolean).join(', '))
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && part.toLowerCase() !== String(name).toLowerCase())
    .join(', ');
  return {
    id: data.id || `net-${lat.toFixed(2)}-${lon.toFixed(2)}`,
    name: String(name),
    region,
    country: data.country || data.countryName || '',
    countryCode: data.countryCode || '',
    lat,
    lon,
    timezone: data.timezone || '',
    population: 0,
    approximate: true,
    approximateSource: data.source || 'ip',
    lang,
  };
}

/* ------------------------------------------------------------------ *
 * Alerts (US only; the server proxies api.weather.gov with a User-Agent)
 * ------------------------------------------------------------------ */

export async function fetchAlerts(lat, lon, countryCode = '') {
  if (!PROXY_ENABLED) return [];
  try {
    const params = { lat: String(lat), lon: String(lon) };
    // The country code lets the alert hub return CAP documents for the country
    // of the selected place instead of scanning the whole world feed.
    if (countryCode) params.cc = String(countryCode).toUpperCase();
    const data = await fetchJson(
      `/api/alerts?${new URLSearchParams(params)}`,
      7000,
    );
    return Array.isArray(data.alerts) ? data.alerts : [];
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ *
 * Radar (RainViewer, global composite)
 * ------------------------------------------------------------------ */

let radarCache = { at: 0, data: null };

export async function fetchRadarFrames() {
  if (radarCache.data && Date.now() - radarCache.at < 5 * 60 * 1000) {
    return radarCache.data;
  }
  const data = await fetchJson(RADAR_URL, DIRECT_TIMEOUT);
  const host = data.host || 'https://tilecache.rainviewer.com';
  const past = data.radar?.past || [];
  const frames = past.slice(-6).map((frame) => ({
    time: frame.time,
    url: `${host}${frame.path}/256/{z}/{x}/{y}/4/1_1.png`,
  }));
  radarCache = { at: Date.now(), data: frames };
  return frames;
}
