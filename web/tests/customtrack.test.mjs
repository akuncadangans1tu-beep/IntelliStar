/**
 * "Your own music" — the drop zone on the setup screen.
 *
 * The request: put an audio file on the landing page (click or drag and drop)
 * and hear it during the broadcast. Three things have to be true for that to be
 * a feature rather than a demo: the file is checked before it is trusted, the
 * engine actually plays it instead of the generated bars, and a file picked once
 * is still there after a reload.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { Music } from '../js/music.js';
import { CustomTrack } from '../js/customtrack.js';
import {
  MAX_TRACK_BYTES,
  formatBytes,
  formatDuration,
  validateTrackFile,
} from '../js/trackstore.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const TRACKSTORE = await read('../js/trackstore.js');
const CUSTOMTRACK = await read('../js/customtrack.js');
const MUSIC = await read('../js/music.js');
const APP = await read('../js/app.js');
const I18N = await read('../js/i18n.js');
const SETUP_CSS = await read('../css/setup.css');
const INDEX = await read('../../web/index.html');

/* --------------------------- what is accepted --------------------------- */

test('an audio file of a sane size is accepted', () => {
  assert.deepEqual(validateTrackFile({ name: 'lagu.mp3', type: 'audio/mpeg', size: 4_000_000 }), { ok: true });
  assert.deepEqual(validateTrackFile({ name: 'lagu.m4a', type: '', size: 4_000_000 }), { ok: true });
  assert.deepEqual(validateTrackFile({ name: 'x.opus', type: 'application/octet-stream', size: 10 }), { ok: true });
});

test('everything else is refused with a reason the console can say', () => {
  assert.equal(validateTrackFile({ name: 'a.mp3', type: 'audio/mpeg', size: 0 }).reason, 'empty');
  assert.equal(validateTrackFile({ name: 'a.mp3', type: 'audio/mpeg', size: MAX_TRACK_BYTES + 1 }).reason, 'tooLarge');
  assert.equal(validateTrackFile({ name: 'notes.txt', type: 'text/plain', size: 900 }).reason, 'notAudio');
  assert.equal(validateTrackFile({ name: 'film.mp4', type: 'video/mp4', size: 900 }).reason, 'notAudio');
  assert.equal(validateTrackFile({}).ok, false);
  // The limit is a mistake-guard, not a technical one: 40 MB is ~45 minutes of
  // 128 kbps audio.
  assert.equal(MAX_TRACK_BYTES, 40 * 1024 * 1024);
});

test('size and length are shown the way a person reads them', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(187), '3:07');
  assert.equal(formatDuration(3600), '60:00');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(4.3 * 1024 * 1024), '4.3 MB');
});

/* ------------------------------ playback ------------------------------- */

test('the engine plays the supplied track instead of the generated bars', () => {
  // AudioContext is absent here, so this exercises the documented fallback: an
  // <audio> element is enough to play the listener's file.
  assert.match(MUSIC, /setTrack\(url\)/);
  assert.match(MUSIC, /get level\(\) \{\s*return this\.trackUrl \? TRACK_LEVEL : SYNTH_LEVEL;/);
  const start = MUSIC.slice(MUSIC.indexOf('  start() {'));
  assert.match(start.slice(0, 900), /if \(this\.trackUrl\)/);
  assert.match(start.slice(0, 1200), /this\.playTrack\(\)/, 'the file starts through playTrack()');
  // Ducking must apply to a real file too, or the narration disappears under it.
  const duck = MUSIC.slice(MUSIC.indexOf('  duck(on) {'));
  assert.match(duck.slice(0, 200), /applyLevel\(on\)/);
  assert.match(MUSIC, /DUCK_RATIO/);
});

test('a track routed through the master gain is ducked by the narrator', () => {
  const chain = MUSIC.slice(MUSIC.indexOf('  ensureAudio()'));
  assert.match(chain.slice(0, 900), /createMediaElementSource/);
  assert.match(chain.slice(0, 900), /connect\(this\.master\)/);
});

test('switching back to the built-in music restarts it', () => {
  // start() refuses to run while `playing`, so clearing a track mid-show has to
  // clear that flag first.
  const setTrack = MUSIC.slice(MUSIC.indexOf('  setTrack(url) {'));
  assert.match(setTrack.slice(0, 1800), /this\.playing = false;\s*this\.start\(\);/);
});

test('a file handed in mid-show silences the generated bars', () => {
  // The reported bug: "even with custom audio, the built-in music still plays".
  // The bars are scheduled by an interval; setTrack used to start the file
  // without stopping it, so both played at once.
  const music = new Music();
  let stopped = 0;
  music.stopSynth = () => { stopped += 1; };
  music.setTrack('blob:first');
  assert.equal(stopped, 1, 'the scheduler is switched off, not merely ignored');
  // …and the same when a *second* file replaces the first.
  music.setTrack('blob:second');
  assert.equal(stopped, 2);
});

test('starting the broadcast never runs two sources', () => {
  const music = new Music();
  let stopped = 0;
  music.stopSynth = () => { stopped += 1; };
  music.enabled = true;
  music.start();                    // no context, no file: returns early
  assert.equal(stopped, 1, 'a stale scheduler is cleared before anything starts');
});

test('a blocked autoplay is reported, and retried on the next gesture', async () => {
  const listeners = [];
  globalThis.window = {
    addEventListener: (type, fn) => listeners.push([type, fn]),
    removeEventListener: () => {},
  };
  try {
    const music = new Music();
    let blocked = 0;
    music.onBlocked = () => { blocked += 1; };
    music.audio = { play: () => Promise.reject(new Error('NotAllowedError')), src: '', loop: true };
    music.playing = true;
    music.playTrack();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(blocked, 1, 'silence with no explanation is the worst outcome');
    assert.equal(music.playing, false);
    assert.equal(listeners.length, 2, 'both pointer and key retry');
    assert.deepEqual(listeners.map(([type]) => type), ['pointerdown', 'keydown']);
  } finally {
    delete globalThis.window;
  }
});

test('the console knows a track is the soundtrack', () => {
  const track = new CustomTrack({ music: new Music(), getLang: () => 'id' });
  assert.equal(track.active, false);
  track.url = 'blob:x';
  assert.equal(track.active, true);
  // The built-in jingle is skipped for it: it *is* the built-in audio.
  assert.match(APP, /if \(!customTrack\.active\) music\.jingle\(\);/);
});

/* --------------------------- the control itself ------------------------- */

test('the track is never uploaded anywhere', () => {
  for (const source of [TRACKSTORE, CUSTOMTRACK]) {
    assert.doesNotMatch(source, /\bfetch\(/, 'a local file must not be sent');
    assert.doesNotMatch(source, /XMLHttpRequest/);
  }
  assert.match(TRACKSTORE, /indexedDB\.open/);
});

test('click and drag and drop both reach the same handler', () => {
  assert.match(CUSTOMTRACK, /drop\.addEventListener\('click'/);
  assert.match(CUSTOMTRACK, /input\.click\(\)/);
  assert.match(CUSTOMTRACK, /addEventListener\('drop'/);
  assert.match(CUSTOMTRACK, /dataTransfer\?\.files\?\.\[0\]/);
  // The whole console is a target: aiming at a small box while dragging is a
  // needless skill test.
  assert.match(CUSTOMTRACK, /const setup = byId\('setup'\)/);
});

test('a dropped file cannot navigate the page away', () => {
  assert.match(CUSTOMTRACK, /document\.addEventListener\('drop', \(event\) => \{\s*if \(this\.hasFiles\(event\)\) event\.preventDefault\(\);/);
});

test('the file is measured before it is trusted', () => {
  // `accept="audio/*"` is a hint; a container can still carry a codec the
  // browser has no decoder for, and that only shows up when it is loaded.
  assert.match(CUSTOMTRACK, /probeAudio/);
  assert.match(CUSTOMTRACK, /addEventListener\('error'/);
  assert.match(CUSTOMTRACK, /setup\.trackUnsupported/);
});

test('a file that is kept is kept for next time', () => {
  assert.match(CUSTOMTRACK, /await saveTrack\(file, duration\)/);
  assert.match(CUSTOMTRACK, /setup\.trackSessionOnly/);
  assert.match(APP, /customTrack\.restore\(\)/);
  assert.match(APP, /customTrack\.relabel\(\)/);
});

test('the message cannot hide under the pinned start button', () => {
  // Found while testing at 1366x768: the status line sat behind the button and
  // its scrim, which `scrollIntoView` does not know about.
  assert.match(CUSTOMTRACK, /reveal\(el\)/);
  assert.match(CUSTOMTRACK, /const reserved = 220;/);
  assert.match(SETUP_CSS, /body\.setup-open \.toast \{\s*bottom: 144px;/);
});

/* ------------------------------- the UI -------------------------------- */

test('the landing page carries a real control, not a decorative box', () => {
  const block = INDEX.slice(
    INDEX.indexOf('<button type="button" class="track-drop"'),
    INDEX.indexOf('id="track-status"') + 200,
  );
  assert.match(block, /<button type="button" class="track-drop" id="track-drop"[\s\S]{0,80}>/, 'keyboard and screen-reader reachable');
  assert.match(block, /<input type="file" id="track-input" accept="audio\/\*[^"]*"/);
  assert.match(block, /id="track-clear"/);
  assert.match(block, /role="status" aria-live="polite"/, 'the result is announced');
  assert.match(block, /data-i18n="setup\.trackTitle"/);
  // It lives with the other audio options.
  assert.ok(INDEX.indexOf('id="music-toggle"') < INDEX.indexOf('id="track-drop"'));
});

test('every string exists in both languages', () => {
  const keys = [
    'setup.trackTitle', 'setup.trackHint', 'setup.trackDrop', 'setup.trackClear',
    'setup.trackActive', 'setup.trackCleared', 'setup.trackEmpty', 'setup.trackNotAudio',
    'setup.trackTooLarge', 'setup.trackUnsupported', 'setup.trackFailed', 'setup.trackSessionOnly',
    'setup.trackTap',
  ];
  for (const key of keys) {
    const hits = I18N.match(new RegExp(`'${key.replace('.', '\\.')}'`, 'g')) || [];
    assert.equal(hits.length, 2, `${key} must exist once per language`);
  }
  assert.match(I18N, /Tarik berkas audio ke sini/);
  assert.match(I18N, /Drop an audio file here/);
});

test('the drop zone and the current track are styled, including the busy state', () => {
  for (const selector of ['.track-drop', '.track-drop.is-over', '.track-drop.is-busy', '.track-current', '.track-status.is-error']) {
    assert.ok(SETUP_CSS.includes(selector), `${selector} is missing`);
  }
});
