/**
 * The EAS attention signal.
 *
 * The tone is generated, not sampled: 853 Hz and 960 Hz sounded together for
 * one second, twice, with a second of silence between. These tests pin the
 * schedule and the two "do not sound" rules (a browser without audio, and the
 * sample bulletin) without needing speakers.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
  ATTENTION_HZ,
  BURST_MS,
  GAP_MS,
  AttentionSignal,
  burstSchedule,
  signalDuration,
} from '../js/eas.js';

const APP = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');

/** A stand-in AudioContext that records what was asked of it. */
function fakeContext() {
  const log = { oscillators: [], gains: 0, started: [], stopped: [] };
  const ctx = {
    currentTime: 10,
    state: 'running',
    destination: { name: 'destination' },
    createGain() {
      log.gains += 1;
      return {
        gain: {
          value: 0,
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
        },
        connect: () => {},
        disconnect: () => {},
      };
    },
    createOscillator() {
      const osc = {
        type: '',
        frequency: { value: 0 },
        connect: () => {},
        disconnect: () => {},
        start: (when) => log.started.push(when),
        stop: (when) => log.stopped.push(when),
      };
      log.oscillators.push(osc);
      return osc;
    },
    resume: () => Promise.resolve(),
  };
  return { ctx, log };
}

test('the signal is the two-tone pair, one second on and one off', () => {
  assert.deepEqual(ATTENTION_HZ, [853, 960]);
  assert.equal(BURST_MS, 1000);
  assert.equal(GAP_MS, 1000);
  assert.deepEqual(burstSchedule(2), [
    { start: 0, duration: 1000 },
    { start: 2000, duration: 1000 },
  ]);
  assert.equal(signalDuration(2), 3000, 'one second of tone, one of silence, one of tone');
  assert.equal(signalDuration(0), 0);
});

test('both tones are started and stopped together', async () => {
  const { ctx, log } = fakeContext();
  // A plain function, not an arrow: `new` cannot call an arrow function, and the
  // class is constructed with `new` just like the real AudioContext.
  const signal = new AttentionSignal({ AudioContext: function AudioContextStub() { return ctx; } });
  const done = signal.play({ bursts: 2 });
  assert.equal(signal.playing, true);
  assert.equal(log.oscillators.length, 2, 'one oscillator per tone');
  assert.deepEqual(log.oscillators.map((o) => o.frequency.value), [853, 960]);
  assert.equal(log.oscillators[0].type, 'sine', 'a square wave would add harmonics that are not in the signal');
  assert.deepEqual(log.started, [10.06, 10.06], 'together, a moment from now');
  assert.equal(log.stopped[0], 10.06 + 3.1, 'stopped when the last burst ends');
  await done;
  assert.equal(signal.playing, false);
});

test('a device without audio is not an error', async () => {
  const signal = new AttentionSignal({ AudioContext: null });
  assert.equal(signal.supported, false);
  assert.equal(await signal.play(), false);
});

test('the show sounds it for any warning page, once', () => {
  // The rules live in app.js: switch on, an alert page on air, once per
  // broadcast. The sample bulletin sounds it too — silencing the preview made
  // "the tone is broken" the only honest report anyone could make.
  assert.match(APP, /if \(state\.easTone === false \|\| attentionPlayed\) return;/);
  assert.match(APP, /attention\.play\(\{ bursts: 2 \}\)/);
  const guard = APP.slice(APP.indexOf('function playAttentionSignal()'));
  assert.doesNotMatch(guard.slice(0, 700), /alert\.sample/, 'the sample is not muted');
  assert.match(APP, /attentionPlayed = false;/, 'reset when a show starts');
});

test('the audio context is opened on the click that starts the show', () => {
  // A context created at alert time can be born suspended, and then the signal
  // is scheduled into a clock that never advances: silence with no error.
  const handler = APP.slice(APP.indexOf("$('start-btn').addEventListener('click'"));
  assert.match(handler.slice(0, 220), /attention\.unlock\(\)/);
  assert.match(APP, /if \(attention\.blocked\) \{/);
  assert.match(APP, /t\(state\.lang, 'eas\.blocked'\)/, 'a blocked browser says why');
});

test('turning the switch off silences a signal already sounding', () => {
  assert.match(APP, /if \(!state\.easTone\) attention\.stop\(\);/);
});
