/**
 * The sky behind the black and white skins.
 *
 * A single shared photograph was the old behaviour: a thunderstorm outlook sat
 * over a sunlit valley and the "Tonight" page ran at noon. The picture now
 * follows the conditions of whichever page is on screen, so these checks pin the
 * mapping down and make sure the files it names actually exist.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import {
  SCENE_PHOTOS,
  applyScene,
  photoKeyFor,
  photoUrl,
  preloadScenePhotos,
  resetScene,
  sceneSubjectFor,
} from '../js/scene.js';

const ASSETS = fileURLToPath(new URL('../assets/backgrounds/scenes/', import.meta.url));

function stubElement() {
  const classes = new Set();
  return {
    classes,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
    },
    dataset: {},
  };
}

test('every photograph a condition can ask for is shipped', async () => {
  const files = (await readdir(ASSETS)).filter((name) => name.endsWith('.jpg')).sort();
  const expected = SCENE_PHOTOS.map((key) => `${key}.jpg`);
  assert.deepEqual(files, expected);
  for (const key of SCENE_PHOTOS) {
    assert.equal(photoUrl(key), `assets/backgrounds/scenes/${key}.jpg`);
  }
});

test('conditions map to the right sky, day and night', () => {
  assert.equal(photoKeyFor('clear', true, 0), 'clear-day');
  assert.equal(photoKeyFor('clear', false, 0), 'clear-night');
  assert.equal(photoKeyFor('rain', true, 63), 'rain-day');
  assert.equal(photoKeyFor('storm', true, 95), 'storm-day');
  assert.equal(photoKeyFor('snow', true, 73), 'snow-day');
  assert.equal(photoKeyFor('fog', true, 45), 'fog-day');
  // Broken cloud and a solid overcast are different skies.
  assert.equal(photoKeyFor('cloudy', true, 2), 'partly-day');
  assert.equal(photoKeyFor('cloudy', true, 3), 'overcast-day');
  // Nothing clear at night may fall back to a daytime frame.
  for (const kind of ['cloudy', 'rain', 'sleet', 'storm', 'fog']) {
    assert.match(photoKeyFor(kind, false, 61), /-night$/, kind);
  }
});

test('a page asks for the sky of the conditions it shows', () => {
  const vm = {
    isDay: false,
    current: { kind: 'rain', code: 63 },
    today: { code: 95 },
    tonight: { code: 3 },
    tomorrow: { code: 0 },
    tomorrowNight: { code: 2 },
  };
  assert.equal(sceneSubjectFor(vm, 'current').kind, 'rain');
  assert.equal(sceneSubjectFor(vm, 'current').isDay, false);
  // The day products stay daytime even in an evening broadcast…
  assert.equal(sceneSubjectFor(vm, 'tomorrow').isDay, true);
  assert.equal(sceneSubjectFor(vm, 'tomorrow').kind, 'clear');
  // …and the night products are night frames.
  assert.equal(sceneSubjectFor(vm, 'tonight').isDay, false);
  assert.equal(sceneSubjectFor(vm, 'tomorrowNight').isDay, false);
  assert.equal(sceneSubjectFor(vm, 'tomorrowNight').kind, 'cloudy');
  // The outlook is about today.
  assert.equal(sceneSubjectFor(vm, 'outlook').kind, 'storm');
  // Unknown pages follow what is happening now.
  assert.equal(sceneSubjectFor(vm, 'radar').kind, 'rain');
});

test('the scene classes still follow the weather and time of day', () => {
  resetScene();
  const element = stubElement();
  applyScene(element, { current: { kind: 'clear' }, isDay: true });
  assert.ok(element.classes.has('scene-clear-day'));

  applyScene(element, { current: { kind: 'rain' }, isDay: false });
  assert.ok(element.classes.has('scene-night'));
  assert.ok(element.classes.has('scene-rain-on'));
  assert.ok(!element.classes.has('scene-clear-day'));

  applyScene(element, { current: { kind: 'storm' }, isDay: true });
  assert.ok(element.classes.has('scene-storm'));
  assert.ok(!element.classes.has('scene-night'));

  applyScene(element, {
    current: { kind: 'clear' },
    isDay: true,
    today: { code: 71 },
  }, sceneSubjectFor({ current: { kind: 'clear', code: 0 }, isDay: true, today: { code: 71 } }, 'today'));
  assert.ok(element.classes.has('scene-snow'), 'the Today page brings its own weather');
});

test('preloading never touches the network in a pure test run', () => {
  // Image is undefined here; the guard has to keep this a no-op instead of
  // throwing while the app boots.
  assert.doesNotThrow(() => preloadScenePhotos(['clear-day']));
  assert.doesNotThrow(() => preloadScenePhotos());
});
