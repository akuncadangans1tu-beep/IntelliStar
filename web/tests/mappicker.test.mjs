/**
 * The map picker's logic, without a browser.
 *
 * The dialog itself needs Leaflet and layout, but the part that decides what a
 * clicked point *is* has to be right everywhere: the reverse geocoder is a
 * third-party service that may be unreachable, blocked or rate limited, and a
 * location picker that stops working in exactly those moments is useless.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { describePoint, formatCoords, openMapPicker } from '../js/mappicker.js';

const realFetch = globalThis.fetch;

function offline() {
  globalThis.fetch = async (url) => {
    throw new Error(`offline: ${url}`);
  };
}

test.afterEach(() => {
  globalThis.fetch = realFetch;
});

test('coordinates are readable and unambiguous', () => {
  assert.equal(formatCoords(-2.9909, 104.7565), '2.991°S 104.757°E');
  assert.equal(formatCoords(3.5, -0.2), '3.500°N 0.200°W');
  assert.equal(formatCoords(0, 0), '0.000°N 0.000°E');
});

test('a point near a built-in city borrows its name when the geocoder is down', async () => {
  offline();
  const place = await describePoint(-2.9909, 104.7565, 'id');
  assert.equal(place.name, 'Palembang');
  assert.equal(place.country, 'Indonesia');
  assert.equal(place.coords, '2.991°S 104.757°E');
  // The forecast needs the exact point, not the city centre.
  assert.equal(place.lat, -2.9909);
  assert.equal(place.lon, 104.7565);
});

test('open water keeps its coordinates instead of naming a far-away city', async () => {
  offline();
  const place = await describePoint(-30.5, -60.2, 'id');
  assert.equal(place.name, '30.500°S 60.200°W');
  assert.equal(place.country, '');
});

test('the picker is inert without a document', async () => {
  assert.equal(await openMapPicker({ lat: 1, lon: 2 }), null);
});
