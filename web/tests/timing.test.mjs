import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  ALERT_HOLD_MAX_MS,
  ALERT_HOLD_MIN_MS,
  alertHoldMs,
  isAlertPage,
  narrationHoldMs,
} from '../js/timing.js';
import { narrationFor, ALERT_SPEECH_CHARS } from '../js/narration.js';
import { estimateSpeechMs } from '../js/tts.js';

const ALERT_BASE = 7000; // the SEGMENTS.waiting time in flavors.js

const LONG_ALERT = {
  event: 'Flood Warning',
  area: 'South Sumatra',
  ends: '2026-12-12T06:00:00-05:00',
  instruction: 'Move to higher ground immediately. Do not drive through flooded roads. '
    + 'Take your emergency kit and check on your neighbours. '.repeat(6),
  description: 'Heavy rain continues across the region, with rivers rising. '.repeat(6),
};

const SHORT_ALERT = { event: 'Flood Advisory', area: 'Palembang' };

test('an alert page never flashes past', () => {
  assert.ok(ALERT_HOLD_MIN_MS >= 10000, 'at least ten seconds on screen');
  assert.equal(alertHoldMs(ALERT_BASE, 0), ALERT_HOLD_MIN_MS, 'a short warning still gets the floor');
  assert.equal(alertHoldMs(ALERT_BASE, 2000), ALERT_HOLD_MIN_MS);
});

test('an alert page lasts as long as the reading', () => {
  const needed = 26000; // a long CAP instruction
  assert.equal(alertHoldMs(ALERT_BASE, needed), needed + 1500);
  assert.ok(alertHoldMs(ALERT_BASE, needed) > ALERT_HOLD_MIN_MS);
});

test('a three-thousand-word CAP document cannot stall the loop', () => {
  assert.equal(alertHoldMs(ALERT_BASE, 10 * 60 * 1000), ALERT_HOLD_MAX_MS);
  assert.ok(ALERT_HOLD_MAX_MS >= 60000, 'but a real warning does get a minute or more');
});

test('a forecast page keeps moving', () => {
  const base = 9000;
  assert.equal(narrationHoldMs(base, 0), base);
  assert.equal(narrationHoldMs(base, 10000), 10500);
  // Never more than sixteen seconds of extension, however long the script.
  assert.equal(narrationHoldMs(base, 120000), base + 16000);
});

test('the two warning pages are the ones with the long hold', () => {
  assert.equal(isAlertPage('single-alert-page'), true);
  assert.equal(isAlertPage('multiple-alerts-page'), true);
  assert.equal(isAlertPage('current-page'), false);
  assert.equal(isAlertPage('7day-page'), false);
});

test('the voice reads the issuing office\'s own words, not just the headline', () => {
  const scriptEn = narrationFor('single-alert-page', { place: { name: 'Palembang' } }, 'en', { alerts: [LONG_ALERT] });
  assert.match(scriptEn, /Weather alert: Flood Warning/);
  assert.match(scriptEn, /South Sumatra/);
  assert.match(scriptEn, /Move to higher ground immediately/, 'the instruction is spoken');
  assert.match(scriptEn, /Heavy rain continues/, 'the description follows it');
  const scriptId = narrationFor('single-alert-page', { place: { name: 'Palembang' } }, 'id', { alerts: [LONG_ALERT] });
  assert.match(scriptId, /Peringatan cuaca/);
  assert.match(scriptId, /Move to higher ground immediately/);
});

test('the reading is capped at a length a broadcast can air', () => {
  const huge = { ...LONG_ALERT, instruction: 'x'.repeat(5000) };
  const script = narrationFor('single-alert-page', {}, 'en', { alerts: [huge] });
  assert.ok(script.length <= ALERT_SPEECH_CHARS + 200, `got ${script.length} characters`);
  assert.ok(ALERT_SPEECH_CHARS >= 300, 'but long enough for real instructions');
});

test('a warning with nothing to add still reads cleanly', () => {
  const script = narrationFor('single-alert-page', {}, 'en', { alerts: [SHORT_ALERT] });
  assert.match(script, /Flood Advisory/);
  assert.equal(/\s{2,}/.test(script.trim()), false, 'no double spaces from missing fields');
});

test('the length the page is held matches the length of the reading', () => {
  // What the show actually does: estimate the script, then hold the page.
  const script = narrationFor('single-alert-page', {}, 'en', { alerts: [LONG_ALERT] });
  const spoken = estimateSpeechMs(script);
  const hold = alertHoldMs(ALERT_BASE, spoken);
  assert.ok(hold >= spoken + 1000, `page ${hold} ms vs voice ${spoken} ms`);
  assert.ok(hold <= ALERT_HOLD_MAX_MS);
});

test('the app actually uses these rules for alert pages', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("import { ALERT_HOLD_MAX_MS, alertHoldMs, isAlertPage, narrationHoldMs } from './timing.js'"));
  assert.ok(app.includes('? alertHoldMs(segment.dur, speechMs(script))'));
  assert.ok(app.includes(': narrationHold(segment.dur, script);'));
  assert.ok(app.includes('const cap = alertPage ? ALERT_NARRATION_CAP_MS : NARRATION_HARD_CAP_MS;'));
  assert.ok(app.includes('const ALERT_NARRATION_CAP_MS = ALERT_HOLD_MAX_MS + 30000;'));
});
