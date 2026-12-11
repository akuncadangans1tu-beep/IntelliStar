/**
 * scene.js — applies a CSS weather scene to the broadcast background.
 */

const SCENE_CLASSES = [
  'scene-clear-day',
  'scene-cloudy-day',
  'scene-rain-day',
  'scene-storm',
  'scene-night',
  'scene-snow',
  'scene-rain-on',
];

let current = [];

export function applyScene(element, vm) {
  if (!element || !vm?.current) return;
  const kind = vm.current.kind;
  const isDay = vm.isDay;

  let scene;
  if (kind === 'storm') scene = 'scene-storm';
  else if (!isDay) scene = 'scene-night';
  else if (kind === 'rain' || kind === 'sleet') scene = 'scene-rain-day';
  else if (kind === 'snow') scene = 'scene-snow';
  else if (kind === 'clear') scene = 'scene-clear-day';
  else scene = 'scene-cloudy-day';

  const next = [scene];
  if (!isDay && (kind === 'rain' || kind === 'sleet')) next.push('scene-rain-on');
  if (!isDay && kind === 'snow') next.push('scene-snow');
  if (kind === 'storm') next.push('scene-rain-on');

  for (const cls of current) {
    if (!next.includes(cls)) element.classList.remove(cls);
  }
  for (const cls of next) element.classList.add(cls);
  current = next;

  // Keep the element's transition classes intact; only scene classes change.
  element.dataset.scene = scene.replace('scene-', '');
}
