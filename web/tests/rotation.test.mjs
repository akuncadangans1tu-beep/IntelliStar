import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  MAX_ROTATION,
  addPlace,
  describeRing,
  isRotating,
  nextPlace,
  removePlace,
  samePlace,
} from '../js/rotation.js';

const PALEMBANG = { name: 'Palembang', lat: -2.9909, lon: 104.7566, region: 'South Sumatra', country: 'Indonesia' };
const BANDUNG = { name: 'Bandung', lat: -6.9175, lon: 107.6191, region: 'West Java', country: 'Indonesia' };
const MEDAN = { name: 'Medan', lat: 3.5952, lon: 98.6722, region: 'North Sumatra', country: 'Indonesia' };
const JAKARTA = { name: 'Jakarta', lat: -6.2088, lon: 106.8456, region: 'Jakarta', country: 'Indonesia' };

test('a ring takes up to three towns, in the order they were added', () => {
  let state = [];
  for (const place of [PALEMBANG, BANDUNG, MEDAN]) {
    const result = addPlace(state, place);
    assert.equal(result.added, true);
    state = result.places;
  }
  assert.equal(state.length, MAX_ROTATION);
  assert.deepEqual(state.map((p) => p.name), ['Palembang', 'Bandung', 'Medan']);
});

test('a fourth town is refused with a reason, not silently dropped', () => {
  const full = [PALEMBANG, BANDUNG, MEDAN];
  const result = addPlace(full, JAKARTA);
  assert.equal(result.added, false);
  assert.equal(result.reason, 'full');
  assert.deepEqual(result.places, full, 'the ring is untouched');
});

test('the same town cannot be added twice', () => {
  const result = addPlace([PALEMBANG], { ...PALEMBANG, name: 'Palembang (again)' });
  assert.equal(result.added, false);
  assert.equal(result.reason, 'duplicate');
  assert.equal(result.places.length, 1);
});

test('a place without coordinates is refused', () => {
  const result = addPlace([], { name: 'Nowhere' });
  assert.equal(result.added, false);
  assert.equal(result.reason, 'invalid');
});

test('two names a few metres apart are the same place', () => {
  assert.equal(samePlace(PALEMBANG, { ...PALEMBANG, lat: -2.99091 }), true);
  assert.equal(samePlace(PALEMBANG, BANDUNG), false);
  assert.equal(samePlace(null, PALEMBANG), false);
});

test('the ring moves on and wraps around', () => {
  const ring = [PALEMBANG, BANDUNG, MEDAN];
  assert.equal(nextPlace(ring, PALEMBANG).name, 'Bandung');
  assert.equal(nextPlace(ring, BANDUNG).name, 'Medan');
  assert.equal(nextPlace(ring, MEDAN).name, 'Palembang');
  // A city that is not in the ring yet starts at the top of it.
  assert.equal(nextPlace(ring, JAKARTA).name, 'Palembang');
});

test('one town is not a rotation', () => {
  assert.equal(nextPlace([PALEMBANG], PALEMBANG), null);
  assert.equal(isRotating({ enabled: true, places: [PALEMBANG] }), false);
  assert.equal(isRotating({ enabled: false, places: [PALEMBANG, BANDUNG] }), false);
  assert.equal(isRotating({ enabled: true, places: [PALEMBANG, BANDUNG] }), true);
});

test('a town can be taken out by position or by value', () => {
  const ring = [PALEMBANG, BANDUNG, MEDAN];
  assert.deepEqual(removePlace(ring, 1).map((p) => p.name), ['Palembang', 'Medan']);
  assert.deepEqual(removePlace(ring, BANDUNG).map((p) => p.name), ['Palembang', 'Medan']);
  assert.deepEqual(removePlace(ring, 99).map((p) => p.name), ['Palembang', 'Bandung', 'Medan']);
});

test('the ring can be read out loud', () => {
  assert.equal(describeRing([PALEMBANG, BANDUNG]), 'Palembang → Bandung');
  assert.equal(describeRing([]), '');
});

test('the setup screen offers the ring in both languages', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of ['rotation-toggle', 'rotation-list', 'rotation-add', 'rotation-next']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.ok(html.includes('css/rotation.css'));

  const i18n = await readFile(new URL('../js/i18n.js', import.meta.url), 'utf8');
  for (const key of ['setup.rotation', 'setup.rotationHint', 'setup.rotationAdd', 'rotation.added', 'rotation.full', 'rotation.duplicate', 'rotation.next', 'rotation.toast', 'rotation.on', 'rotation.remove', 'rotation.empty', 'rotation.invalid']) {
    assert.equal(i18n.split(`'${key}'`).length - 1, 2, `${key} in both languages`);
  }
});

test('the broadcast really rotates instead of stopping', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("import {\n  MAX_ROTATION,"), 'the rules are imported, not re-implemented');
  assert.ok(app.includes('const rotating = isRotating(state.rotation);'));
  assert.ok(app.includes('if (state.loop || rotating)'));
  assert.ok(app.includes('if (rotating) advanceRotation();'));
  assert.ok(app.includes('rotation: state.rotation,'), 'the ring survives a reload');
});
