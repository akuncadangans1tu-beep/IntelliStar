import test from 'node:test';
import assert from 'node:assert/strict';

import { matchRegion, rankPlaces, REGIONS, repairStoredPlace, scorePlace } from '../js/places.js';
import { searchPlaces } from '../js/api.js';

const jsonResponse = (payload) => ({
  ok: true,
  status: 200,
  json: async () => payload,
});

/** A geocoder payload where the homonym abroad is the only *exact* small name. */
const ARIZONA_GEOCODER = {
  results: [
    {
      id: 1,
      name: 'Arizona',
      latitude: 13.9211,
      longitude: -89.9022,
      country: 'El Salvador',
      country_code: 'SV',
      admin1: 'Ahuachapán',
      population: 620,
      feature_code: 'PPL',
      timezone: 'America/El_Salvador',
    },
    {
      id: 2,
      name: 'Arizona',
      latitude: 33.4484,
      longitude: -112.074,
      country: 'United States',
      country_code: 'US',
      admin1: 'Arizona',
      population: 7151502,
      feature_code: 'ADM1',
      timezone: 'America/Phoenix',
    },
  ],
};

test('region names resolve to the right country', () => {
  const arizona = matchRegion('Arizona');
  assert.ok(arizona, 'Arizona must resolve to a region');
  assert.equal(arizona.name, 'Arizona');
  assert.equal(arizona.countryCode, 'US');
  assert.equal(arizona.country, 'United States');
  assert.ok(Math.abs(arizona.lat - 33.45) < 1, 'Arizona must sit in the US southwest');
  assert.ok(arizona.lon < -100, 'Arizona must not be near El Salvador');

  // Country / qualifier suffixes people actually type.
  assert.equal(matchRegion('Arizona, US').countryCode, 'US');
  assert.equal(matchRegion('arizona usa').countryCode, 'US');
  assert.equal(matchRegion('  ARIZONA  ').countryCode, 'US');

  // Indonesian provinces work the same way.
  assert.equal(matchRegion('Jawa Barat').countryCode, 'ID');
  assert.equal(matchRegion('sumsel').name, 'Sumatera Selatan');
  assert.equal(matchRegion('Sumatera Selatan').countryCode, 'ID');

  // Two-letter state codes only when typed in capitals, so ordinary words are
  // not hijacked by a state abbreviation.
  assert.equal(matchRegion('AZ').name, 'Arizona');
  assert.equal(matchRegion('az'), null);
  assert.equal(matchRegion('in'), null);
  assert.equal(matchRegion('me'), null);

  // Not a region: keep going through the geocoders.
  assert.equal(matchRegion('Palembang'), null);
  assert.equal(matchRegion('Bandung'), null);
});

test('every region entry is usable as a place', () => {
  assert.ok(REGIONS.length > 60);
  for (const region of REGIONS) {
    const place = matchRegion(region.name);
    assert.ok(place, `${region.name} must match`);
    assert.ok(Number.isFinite(place.lat) && Number.isFinite(place.lon), region.name);
    assert.ok(place.lat >= -90 && place.lat <= 90, region.name);
    assert.ok(place.lon >= -180 && place.lon <= 180, region.name);
    assert.ok(['US', 'ID'].includes(place.countryCode), region.name);
  }
});

test('relevance ranking beats raw population', () => {
  const elSalvador = {
    name: 'Arizona',
    region: 'Ahuachapán',
    country: 'El Salvador',
    countryCode: 'SV',
    lat: 13.92,
    lon: -89.9,
    population: 620,
    featureCode: 'PPL',
  };
  const usState = {
    name: 'Arizona',
    region: 'United States',
    country: 'United States',
    countryCode: 'US',
    lat: 33.45,
    lon: -112.07,
    population: 7151502,
    featureCode: 'ADM1',
  };
  assert.ok(scorePlace(usState, 'Arizona') > scorePlace(elSalvador, 'Arizona'));
  assert.deepEqual(
    rankPlaces([elSalvador, usState], 'Arizona').map((place) => place.countryCode),
    ['US', 'SV'],
  );

  // A state entry (kind: region) also outranks look-alike hamlets.
  const typical = { name: 'Arizona City', region: 'Arizona', country: 'United States', population: 1000, featureCode: 'PPL' };
  const region = { ...usState, kind: 'region' };
  assert.ok(scorePlace(region, 'Arizona') > scorePlace(typical, 'Arizona'));
});

test('searching "Arizona" never returns El Salvador', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  try {
    const results = await searchPlaces('Arizona', 'en');
    assert.equal(results.length, 1);
    assert.equal(results[0].countryCode, 'US');
    assert.equal(results[0].country, 'United States');

    const region = await searchPlaces('Jawa Barat', 'id');
    assert.equal(region[0].countryCode, 'ID');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('geocoder homonyms are re-ranked before reaching the UI', async () => {
  const originalFetch = globalThis.fetch;
  // "Arizona City" is not an exact region name, so the geocoder pipeline runs.
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('geocoding-api.open-meteo.com')) return jsonResponse(ARIZONA_GEOCODER);
    if (url.includes('photon.komoot.io')) return jsonResponse({ features: [] });
    throw new Error(`unexpected fetch ${url}`);
  };
  try {
    const results = await searchPlaces('Arizona City', 'en');
    assert.ok(results.length >= 1);
    assert.equal(results[0].countryCode, 'US', 'the US state must come first');
    const salvador = results.findIndex((place) => place.countryCode === 'SV');
    if (salvador !== -1) {
      assert.ok(salvador > 0, 'the Salvadoran homonym may only appear below the US state');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a wrongly stored place is repaired on load', () => {
  const stored = {
    id: 'om-1',
    name: 'Arizona',
    country: 'El Salvador',
    countryCode: 'SV',
    lat: 13.9211,
    lon: -89.9022,
  };
  const fixed = repairStoredPlace(stored);
  assert.equal(fixed.countryCode, 'US');
  assert.equal(fixed.country, 'United States');
  assert.ok(fixed.lon < -100);

  const palembang = { name: 'Palembang', country: 'Indonesia', countryCode: 'ID', lat: -2.99, lon: 104.75 };
  assert.deepEqual(repairStoredPlace(palembang), palembang, 'valid places are untouched');
  assert.equal(repairStoredPlace(null), null);
  assert.deepEqual(
    repairStoredPlace({ name: 'Budapest', country: 'Hungary', countryCode: 'HU', lat: 47.5, lon: 19.04 }).name,
    'Budapest',
  );
});
