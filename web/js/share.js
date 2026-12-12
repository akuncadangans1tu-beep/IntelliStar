/**
 * share.js — a broadcast you can send to someone.
 *
 * Every choice that matters on air is a word in the URL: where, which language,
 * which skin, how long. A link therefore reproduces the same bulletin without a
 * server, a database, or an account — and it doubles as the OBS browser-source
 * URL, since OBS can only be handed a URL.
 *
 * The two directions live here, away from the DOM, so the round trip
 * (setup → link → setup) can be tested without a browser.
 */

/** Words a share link may carry, in the order they are written. */
export const SHARE_WORDS = [
  'lat', 'lon', 'name', 'region', 'country', 'countryCode',
  'lang', 'units', 'visual', 'flavor', 'duration', 'tts', 'music', 'demo', 'alert', 'start',
];

/** Setup values that are simply copied to the URL under the same name. */
const PLAIN = ['lang', 'units', 'visual', 'flavor', 'duration'];

/**
 * Turn the current setup into a query string.
 *
 * Only what was actually chosen is written, so a link stays short and a reader
 * can see at a glance what was pinned.
 */
export function toQuery(state = {}, place = null) {
  const params = new URLSearchParams();
  const lat = Number(place?.lat);
  const lon = Number(place?.lon);
  if (place && Number.isFinite(lat) && Number.isFinite(lon)) {
    params.set('lat', trim(lat));
    params.set('lon', trim(lon));
    for (const key of ['name', 'region', 'country', 'countryCode']) {
      const value = String(place[key] ?? '').trim();
      if (value) params.set(key, value);
    }
  }
  for (const key of PLAIN) {
    const value = state[key];
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  // Which voice reads the forecast, or `off` for a silent bulletin.
  if (state.tts) params.set('tts', String(state.tts));
  // One flag per switch that is *on*; an absent flag is the default (off), which
  // keeps the common link free of noise.
  if (state.music) params.set('music', '1');
  if (state.forceDemo) params.set('demo', '1');
  if (state.forceAlert) params.set('alert', '1');
  if (state.start) params.set('start', '1');
  return params.toString();
}

/** Read a query string back into a place and a set of setup options. */
export function fromQuery(search = '') {
  const params = new URLSearchParams(String(search).replace(/^\?/, ''));
  const options = {};
  for (const key of ['lang', 'units', 'visual', 'flavor']) {
    const value = params.get(key);
    if (value) options[key] = value;
  }
  // `duration` is a number of seconds; anything unreadable means "default".
  const duration = Number(params.get('duration'));
  if (params.get('duration') && Number.isFinite(duration) && duration > 0) {
    options.duration = duration;
  }
  const tts = params.get('tts');
  if (tts) options.tts = tts;
  for (const [flag, key] of [['music', 'music'], ['demo', 'forceDemo'], ['alert', 'forceAlert'], ['start', 'start']]) {
    if (params.has(flag)) options[key] = params.get(flag) !== '0';
  }
  return { place: readPlace(params), options };
}

/** `?lat=-2.99&lon=104.75&name=Palembang` — or null when the link has no place. */
export function readPlace(params) {
  const has = (key) => params.has(key) && params.get(key) !== '';
  if (!has('lat') || !has('lon')) return null;
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return {
    name: params.get('name') || `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
    lat,
    lon,
    region: params.get('region') || '',
    country: params.get('country') || '',
    countryCode: params.get('countryCode') || '',
  };
}

/** A shareable absolute URL for the current bulletin. */
export function shareLink(state, place, base = '') {
  const url = new URL(base || (typeof location !== 'undefined' ? location.href : 'http://localhost/'));
  url.search = toQuery(state, place);
  url.hash = '';
  return url.toString();
}

/** Two decimals are plenty for a forecast and keep the link readable. */
function trim(value) {
  return String(Number(Number(value).toFixed(3)));
}
