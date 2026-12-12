/**
 * "Use my location" when the device will not give one.
 *
 * The reported dead end: the site permission is granted, `getCurrentPosition`
 * still fails (code 3 in a desktop with no location provider, code 1 when the
 * operating system denies it), and the only advice on screen was "pick the spot
 * on the map instead" — after a single 10s attempt. Three things had to change:
 *
 *   * ask twice, with the opposite provider (coarse network fix, then a fresh
 *     high-accuracy fix), because a device often answers one and times out on
 *     the other;
 *   * fall back to the connection itself (BigDataCloud answers without
 *     coordinates from the client IP), which needs no permission at all;
 *   * when even that fails, put the map in the message as a button and keep the
 *     status line visible on a laptop window, where it used to sit below the
 *     fold.
 *
 * A real denial is still respected: nothing is estimated behind the user's back.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { networkPlace } from '../js/api.js';
import { PLACES, placeFromTimezone } from '../js/places.js';

const APP = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
const I18N = (await readFile(new URL('../js/i18n.js', import.meta.url), 'utf8')).replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const SETUP_CSS = await readFile(new URL('../css/setup.css', import.meta.url), 'utf8');

/** Run `fn` with `fetch` replaced, then put the real one back. */
async function withFetch(impl, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

/* ------------------------- network estimate ------------------------- */

test('the network estimate sends no coordinates at all', async () => {
  let seen = null;
  await withFetch(
    async (url) => {
      seen = String(url);
      return jsonResponse({
        latitude: -2.9803,
        longitude: 104.7701,
        lookupSource: 'ip',
        city: 'Palembang',
        locality: 'Kota Palembang',
        principalSubdivision: 'Sumatera Selatan',
        countryName: 'Indonesia',
        countryCode: 'ID',
      });
    },
    async () => {
      const place = await networkPlace('id');
      // This is the whole point: no latitude/longitude pair is sent, so the
      // service answers from the connection.
      assert.doesNotMatch(seen, /latitude=/);
      assert.doesNotMatch(seen, /longitude=/);
      assert.match(seen, /localityLanguage=id/);
      assert.equal(place.name, 'Palembang');
      assert.equal(place.lat, -2.9803);
      assert.equal(place.lon, 104.7701);
      assert.equal(place.countryCode, 'ID');
      assert.equal(place.approximate, true, 'the caller must be able to say it is a guess');
      // The city is not repeated in its own region line.
      assert.doesNotMatch(place.region, /^Palembang\b/);
    },
  );
});

test('a network estimate without coordinates or a name is refused', async () => {
  await withFetch(
    async () => jsonResponse({ city: 'Nowhere' }),
    async () => {
      await assert.rejects(() => networkPlace('id'));
    },
  );
});

/* --------------------------- the request ---------------------------- */

test('the position is requested twice, with the opposite provider', () => {
  // A coarse network fix and a fresh accurate one: one of them usually answers.
  const attempts = APP.match(/for \(const options of \[[\s\S]*?\]\) \{/);
  assert.ok(attempts, 'the attempts are listed');
  assert.match(attempts[0], /enableHighAccuracy: false/);
  assert.match(attempts[0], /enableHighAccuracy: true/);
  assert.match(attempts[0], /maximumAge: 0/);
});

test('the flow falls back to the network before showing an error', () => {
  const flow = APP.slice(APP.indexOf('async function onGeolocate()'));
  const networkAt = flow.indexOf('networkPlace(state.lang)');
  const errorAt = flow.indexOf("setStatus(t(state.lang, key), 'error'");
  assert.ok(networkAt > 0 && errorAt > networkAt, 'the network estimate is tried before failing');
});

test('a denied permission is respected: no estimate behind the user\'s back', () => {
  const flow = APP.slice(APP.indexOf('async function onGeolocate()'));
  assert.match(flow, /const consentMissing = permission === 'denied';/);
  const guard = flow.indexOf('if (!consentMissing)');
  const call = flow.indexOf('networkPlace(state.lang)');
  assert.ok(guard > 0 && call > guard, 'the estimate runs only when consent is not missing');
});

test('a granted permission with no position is reported as a device problem', () => {
  const flow = APP.slice(APP.indexOf('async function onGeolocate()'));
  // "Could not determine your location. Try again." was both wrong (the user
  // had already allowed it) and useless (two attempts had just failed).
  assert.match(flow, /consentMissing \|\| \(code === 1 && permission !== 'granted'\)/);
  assert.match(flow, /\? 'setup\.geoDenied'\s*:\s*'setup\.geoBlocked'/);
});

/* ------------------------------ message ----------------------------- */

test('every failure offers the map as a click, not as directions', () => {
  const flow = APP.slice(APP.indexOf('async function onGeolocate()'));
  const failure = flow.slice(flow.indexOf("setStatus(t(state.lang, key), 'error'"));
  assert.match(failure, /label: t\(state\.lang, 'setup\.map'\)/);
  assert.match(failure, /onClick: onPickOnMap/);
  // And the status renderer has to be able to show that button.
  const setStatus = APP.slice(APP.indexOf('function setStatus('));
  assert.match(setStatus.slice(0, 900), /status-action/);
  assert.match(SETUP_CSS, /\.status-action \{/);
});

test('the status line is pinned above the start button on a laptop window', () => {
  // At 1366x768 the message sat below the fold: the advice was there, the
  // button was not.
  const media = SETUP_CSS.slice(SETUP_CSS.indexOf('@media (max-height: 1000px)'));
  assert.match(media.slice(0, 3000), /body\.setup-open #setup-status \{[^}]*position: fixed/);
  assert.match(media.slice(0, 3000), /body\.setup-open #setup-status \{[^}]*bottom: 92px/);
});

test('the estimate and the device failure are explained in both languages', () => {
  for (const key of ['setup.geoApprox', 'setup.geoBlocked', 'setup.geoDenied']) {
    const hits = I18N.match(new RegExp(`'${key.replace('.', '\\.')}'`, 'g')) || [];
    assert.equal(hits.length, 2, `${key} must exist once per language`);
  }
  // The old wording pushed the user away with "it takes one click"; now the app
  // says what it did (an estimate) or that it tried everything.
  assert.match(I18N, /diperkirakan dari jaringan/);
  assert.match(I18N, /estimated from your network/);
});

/* ------------------- the same-origin route ------------------- */

test('the lookup prefers the server, so a broken certificate store is not fatal', async () => {
  // Reproduced from the field: the page called BigDataCloud itself and the
  // console said net::ERR_CERT_AUTHORITY_INVALID (a proxy re-signing TLS, or a
  // stale root store). Same-origin /api/iplocate asks the server, whose own
  // trust store still works, and the browser never sees that host.
  globalThis.location = { hostname: 'localhost', protocol: 'http:', href: 'http://localhost:8000/' };
  const { networkPlace: proxied } = await import('../js/api.js?proxy=1');
  const seen = [];
  const place = await withFetch(
    async (url) => {
      seen.push(String(url));
      return jsonResponse({
        id: 'net--2.98-104.77',
        name: 'Palembang',
        region: 'Sumatera Selatan',
        country: 'Indonesia',
        countryCode: 'ID',
        lat: -2.9803,
        lon: 104.7701,
        timezone: 'Asia/Jakarta',
        approximate: true,
        source: 'ipapi',
      });
    },
    () => proxied('id'),
  );
  assert.deepEqual(seen, ['/api/iplocate?lang=id'], 'one same-origin request, no public host');
  assert.equal(place.name, 'Palembang');
  assert.equal(place.approximate, true);
  assert.equal(place.approximateSource, 'ipapi');
  delete globalThis.location;
});

test('a failing server proxy still falls back to the public service', async () => {
  globalThis.location = { hostname: 'localhost', protocol: 'http:', href: 'http://localhost:8000/' };
  const { networkPlace: proxied } = await import('../js/api.js?proxy=2');
  const seen = [];
  const place = await withFetch(
    async (url) => {
      seen.push(String(url));
      if (String(url).startsWith('/api/iplocate')) return jsonResponse({ error: 'ip_lookup_unavailable' }, 502);
      return jsonResponse({
        latitude: -2.9803, longitude: 104.7701, city: 'Palembang',
        principalSubdivision: 'Sumatera Selatan', countryName: 'Indonesia', countryCode: 'ID',
      });
    },
    () => proxied('id'),
  );
  assert.equal(seen.length, 2, 'server first, then the direct call');
  assert.equal(place.approximate, true);
  assert.equal(place.name, 'Palembang');
  delete globalThis.location;
});

test('the map pin also survives a broken certificate store', async () => {
  // Same failure mode, different call: reverse geocoding a coordinate.
  globalThis.location = { hostname: 'localhost', protocol: 'http:', href: 'http://localhost:8000/' };
  const { reversePlace } = await import('../js/api.js?proxy=3');
  const seen = [];
  const place = await withFetch(
    async (url) => {
      seen.push(String(url));
      if (String(url).includes('bigdatacloud')) throw new TypeError('Failed to fetch');
      return jsonResponse({ name: 'Palembang', region: 'Sumatera Selatan', country: 'Indonesia',
        countryCode: 'ID', lat: -2.99, lon: 104.75 });
    },
    () => reversePlace(-2.99, 104.75, 'id'),
  );
  assert.match(seen[1], /^\/api\/reverse\?/);
  assert.equal(place.name, 'Palembang');
  delete globalThis.location;
});

/* ------------------- the offline last resort ------------------- */

test('a device with no network still lands on a real city', () => {
  const place = placeFromTimezone('id-ID');
  assert.equal(place.approximate, true);
  assert.equal(place.approximateSource, 'timezone');
  assert.ok(place.name && PLACES.some((entry) => entry.name === place.name));
  assert.ok(Number.isFinite(place.lat) && Number.isFinite(place.lon));
});

test('a place built from the time zone raises no error and needs no fetch', async () => {
  // It has to work with the network completely gone.
  const place = await withFetch(
    async () => {
      throw new TypeError('Failed to fetch');
    },
    async () => placeFromTimezone('en-US'),
  );
  assert.ok(place.name);
});

test('the flow uses the time zone before it gives up', () => {
  const flow = APP.slice(APP.indexOf('async function onGeolocate()'));
  const networkAt = flow.indexOf('await networkPlace(state.lang)');
  const tzAt = flow.indexOf('placeFromTimezone(');
  const errorAt = flow.indexOf("setStatus(t(state.lang, key), 'error'");
  assert.ok(networkAt > 0 && tzAt > networkAt, 'the time zone is tried after the network');
  assert.ok(errorAt > tzAt, 'and only after that does the message appear');
});

test('the time-zone estimate says so in both languages', () => {
  for (const lang of ['id', 'en']) {
    assert.ok(I18N.includes(`'setup.geoApproxTz'`), 'the key exists');
  }
  assert.equal((I18N.match(/'setup\.geoApproxTz'/g) || []).length, 2);
  assert.match(I18N, /zona waktu perangkat/);
  assert.match(I18N, /device time zone/);
});
