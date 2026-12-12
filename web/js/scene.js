/**
 * scene.js — the sky behind the broadcast.
 *
 * Generation 1 paints its own flat sky (gen1.css hides these layers), but the
 * black and white skins are built on a photograph, like the broadcasts they
 * copy: an aerial shot of a river valley that changes with the weather and the
 * time of day. A single fixed photo was wrong in an obvious way — a thunderstorm
 * page over a sunlit valley, a "Tonight" page at noon — so the photo follows
 * the conditions of whatever is on screen, fading between frames.
 *
 * Two stacked layers do the fading (a background-image swap would flash), and a
 * CSS scrim above them keeps white type readable over a bright sky.
 */

import { normalizeCode, weatherKind } from './weather.js';

const SCENE_CLASSES = [
  'scene-clear-day',
  'scene-cloudy-day',
  'scene-rain-day',
  'scene-storm',
  'scene-night',
  'scene-snow',
  'scene-rain-on',
];

const PHOTO_DIR = 'assets/backgrounds/scenes/';

/**
 * One photo per group and half of the day. Groups with no night photograph of
 * their own fall back to the overcast night frame — it is dark, cloudy and
 * neutral, so the rain streaks or the storm tint read correctly on top of it.
 */
const PHOTOS = {
  clear: { day: 'clear-day', night: 'clear-night' },
  partly: { day: 'partly-day', night: 'overcast-night' },
  cloudy: { day: 'overcast-day', night: 'overcast-night' },
  rain: { day: 'rain-day', night: 'overcast-night' },
  sleet: { day: 'rain-day', night: 'overcast-night' },
  storm: { day: 'storm-day', night: 'overcast-night' },
  fog: { day: 'fog-day', night: 'overcast-night' },
  snow: { day: 'snow-day', night: 'snow-day' },
};

/** Every photograph that ships with the app, for preloading and for tests. */
export const SCENE_PHOTOS = Object.freeze(
  [...new Set(Object.values(PHOTOS).flatMap((pair) => [pair.day, pair.night]))].sort(),
);

let currentKey = null;
let liveSlot = 0;
let lastRendered = null;

/**
 * Which photograph belongs to these conditions.
 *
 * Broken cloud (codes 1 and 2) is a noticeably different sky from a solid
 * overcast (code 3), and the app has separate pictures for both, so the code
 * decides between them when it is available.
 */
export function photoKeyFor(kind, isDay, code) {
  const c = normalizeCode(code);
  let group = PHOTOS[kind] ? kind : 'cloudy';
  if (group === 'cloudy' && (c === 1 || c === 2)) group = 'partly';
  if (group === 'partly' && c === 3) group = 'cloudy';
  const pair = PHOTOS[group];
  return isDay ? pair.day : pair.night;
}

export function photoUrl(key) {
  return `${PHOTO_DIR}${key}.jpg`;
}

function toneFor(key, isDay) {
  if (key.endsWith('-night')) return 'night';
  if (isDay) return 'day';
  // A day photograph standing in at night needs to be pushed down or it looks
  // like noon; the night pictures are already graded.
  return 'dusk';
}

/**
 * Show the photograph for `subject` behind the broadcast.
 *
 * Kept defensive on purpose: the unit tests drive `applyScene` with a stub
 * element that has no DOM inside it.
 */
export function setScenePhoto(element, subject) {
  if (!element || !subject) return null;
  const key = photoKeyFor(subject.kind, subject.isDay !== false, subject.code);
  if (!element.querySelectorAll) {
    currentKey = key; // no DOM to paint into
    return key;
  }
  const layers = [...element.querySelectorAll('.scene-photo')];
  if (!layers.length) {
    currentKey = key;
    return key;
  }
  if (key === currentKey) return key;

  const next = layers[liveSlot % layers.length];
  const previous = lastRendered;
  currentKey = key;
  liveSlot = (liveSlot + 1) % Math.max(layers.length, 1);

  const paint = () => {
    next.style.backgroundImage = `url("${photoUrl(key)}")`;
    next.dataset.key = key;
    next.dataset.tone = toneFor(key, subject.isDay !== false);
    next.classList.add('is-live');
    for (const layer of layers) {
      if (layer !== next) layer.classList.remove('is-live');
    }
    lastRendered = next;
    if (previous && previous !== next) previous.dataset.key = '';
  };

  // Decode before revealing: a half-decoded 1920px JPEG over a dark stage is a
  // visible flash of grey.
  const probe = new Image();
  probe.decoding = 'async';
  probe.src = photoUrl(key);
  if (probe.decode) probe.decode().then(paint).catch(paint);
  else probe.onload = paint;
  return key;
}

/**
 * Apply the scene classes for these conditions, and swap the photograph if it
 * changed. `subject` defaults to the current conditions.
 */
export function applyScene(element, vm, subject = null) {
  if (!element || !vm?.current) return;
  const conditions = subject || { kind: vm.current.kind, isDay: vm.isDay, code: vm.current.code };
  const kind = conditions.kind;
  const isDay = conditions.isDay !== false;

  let scene;
  if (kind === 'storm') scene = 'scene-storm';
  else if (!isDay) scene = 'scene-night';
  else if (kind === 'rain' || kind === 'sleet') scene = 'scene-rain-day';
  else if (kind === 'snow') scene = 'scene-snow';
  else if (kind === 'fog') scene = 'scene-cloudy-day';
  else if (kind === 'clear') scene = 'scene-clear-day';
  else scene = 'scene-cloudy-day';

  const next = [scene];
  if (!isDay && (kind === 'rain' || kind === 'sleet')) next.push('scene-rain-on');
  if (!isDay && kind === 'snow') next.push('scene-snow');
  if (kind === 'storm') next.push('scene-rain-on');

  for (const cls of SCENE_CLASSES) {
    if (!next.includes(cls)) element.classList.remove(cls);
  }
  for (const cls of next) element.classList.add(cls);

  // Keep the element's transition classes intact; only scene classes change.
  if (element.dataset) element.dataset.scene = scene.replace('scene-', '');
  setScenePhoto(element, conditions);
}

/**
 * The conditions a page is about, so the sky matches what the page says.
 * "Tonight" and "Tomorrow night" are night pictures; the day products stay
 * daytime even in an evening broadcast, exactly like the real rundown.
 */
export function sceneSubjectFor(vm, segmentId) {
  if (!vm) return null;
  const day = (model) => ({
    kind: weatherKind(model?.code ?? vm.current?.code),
    isDay: true,
    code: model?.code ?? vm.current?.code,
  });
  switch (segmentId) {
    case 'today':
    case 'outlook':
      return day(vm.today);
    case 'tomorrow':
      return day(vm.tomorrow);
    case 'tonight':
      return { kind: weatherKind(vm.tonight?.code ?? vm.current?.code), isDay: false, code: vm.tonight?.code };
    case 'tomorrowNight':
      return { kind: weatherKind(vm.tomorrowNight?.code ?? vm.current?.code), isDay: false, code: vm.tomorrowNight?.code };
    default:
      return { kind: vm.current?.kind, isDay: vm.isDay !== false, code: vm.current?.code };
  }
}

/** Warm the browser cache so a page change never waits on a download. */
export function preloadScenePhotos(keys = SCENE_PHOTOS) {
  if (typeof Image === 'undefined') return;
  for (const key of keys) {
    const img = new Image();
    img.decoding = 'async';
    img.src = photoUrl(key);
  }
}

/** Reset the module between shows (and between tests). */
export function resetScene() {
  currentKey = null;
  liveSlot = 0;
  lastRendered = null;
}
