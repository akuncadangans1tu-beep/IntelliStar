import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PACKS } from '../js/lang-packs.js';
import { LANGS, DEFAULT_LANG, t } from '../js/i18n.js';
import { buildLastYear, conditionText, longDate } from '../js/weather.js';

const NEW_LANGS = ['es', 'pt', 'ja'];

/**
 * Strings that are the same in every language on purpose: unit symbols, the
 * campaign hashtag, and words Spanish and Portuguese genuinely share with
 * English ("Radar", "Regional").
 */
const SHARED_ON_PURPOSE = new Set([
  'ending.amazing',
  'unit.celsius', 'unit.fahrenheit', 'unit.hpa', 'unit.inhg', 'unit.km',
  'unit.kmh', 'unit.mph', 'unit.ugm3', 'unit.imperialToggle', 'unit.metricToggle',
  'radar.attribution',
  // Cognates: a translation that says the same word is not a missed translation.
  'ldl.temp', 'radar.frame', 'timeline.radar', 'timeline.regional',
  // An em dash is not English.
  'uv.unknown',
]);

async function englishDictionary() {
  const source = await readFile(new URL('../js/i18n.js', import.meta.url), 'utf8');
  const start = source.indexOf('  en: {');
  const block = source.slice(start, source.indexOf('\n};', start));
  // Values are written with either quote style: "Today's high" needs doubles.
  const entries = [...block.matchAll(/^    '([^']+)':\s*(?:'((?:[^'\\]|\\.)*)'|"([^"]*)"),?$/gm)];
  return new Map(entries.map((m) => [m[1], m[2] ?? m[3]]));
}

function placeholders(text) {
  return [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

test('the three new languages are offered', () => {
  for (const lang of NEW_LANGS) {
    assert.ok(LANGS.includes(lang), `${lang} is in LANGS`);
    assert.ok(PACKS[lang], `${lang} has a pack`);
  }
  assert.equal(LANGS[0], DEFAULT_LANG, 'Indonesian stays the default');
});

test('a pack cannot invent a key the dictionary does not have', async () => {
  const en = await englishDictionary();
  for (const lang of NEW_LANGS) {
    for (const key of Object.keys(PACKS[lang])) {
      assert.ok(en.has(key), `${lang}: '${key}' is not an English key`);
    }
  }
});

test('every placeholder survives translation', async () => {
  const en = await englishDictionary();
  for (const lang of NEW_LANGS) {
    for (const [key, value] of Object.entries(PACKS[lang])) {
      assert.deepEqual(
        placeholders(value),
        placeholders(en.get(key)),
        `${lang}: '${key}' dropped or renamed a placeholder`,
      );
    }
  }
});

test('nothing is left in English by accident', async () => {
  const en = await englishDictionary();
  for (const lang of NEW_LANGS) {
    const same = Object.entries(PACKS[lang])
      .filter(([key, value]) => en.get(key) === value && !SHARED_ON_PURPOSE.has(key))
      .map(([key]) => key);
    assert.deepEqual(same, [], `${lang} still has English text`);
  }
});

test('the on-air text is all there: pages, timeline, conditions, days', () => {
  const required = [
    ...['now', 'radar', 'today', 'tonight', 'tomorrow', 'tomorrowNight', 'outlook', 'hourly', 'lastYear', 'almanac', 'air', 'regional', 'alertSingle'],
    ...[0, 1, 2, 3, 45, 61, 63, 65, 71, 80, 95, 99].map((code) => `wx.${code}`),
    ...[0, 1, 2, 3, 45, 61, 63, 65, 71, 80, 95, 99].map((code) => `wxs.${code}`),
    ...[0, 1, 2, 3, 4, 5, 6].map((day) => `day.${day}`),
  ];
  for (const lang of NEW_LANGS) {
    for (const key of required) {
      const isPage = !key.includes('.');
      assert.ok(PACKS[lang][isPage ? `page.${key}` : key], `${lang} is missing ${key}`);
    }
  }
});

test('a condition reads as that language, not as English', () => {
  assert.equal(conditionText(61, 'es'), 'Lluvia ligera');
  assert.equal(conditionText(61, 'pt'), 'Chuva leve');
  assert.equal(conditionText(61, 'ja'), '弱い雨');
  assert.notEqual(conditionText(95, 'ja'), conditionText(95, 'en'));
});

test('a date is written the way the language writes it', () => {
  assert.equal(longDate('2025-12-11', 'es'), '11 diciembre 2025');
  assert.equal(longDate('2025-12-11', 'pt'), '11 dezembro 2025');
  assert.equal(longDate('2025-12-11', 'ja'), '2025年12月11日');
});

test('the year-old page speaks the new languages too', () => {
  const archive = {
    daily: {
      time: ['2025-12-11'],
      weather_code: [61],
      temperature_2m_max: [28.4],
      temperature_2m_min: [23.1],
      precipitation_sum: [12.6],
    },
  };
  assert.equal(buildLastYear(archive, { lang: 'es' }).text, 'Lluvia ligera');
  assert.equal(buildLastYear(archive, { lang: 'ja' }).label, '2025年12月11日');
  assert.equal(buildLastYear(archive, { lang: 'pt', units: 'imperial' }).precip, '0.5 pol');
});

test('a key the pack does not carry falls back to English, never to a raw key', () => {
  // The settings screen's own furniture is deliberately not translated yet.
  assert.equal(t('ja', 'setup.visual'), t('en', 'setup.visual'));
  assert.notEqual(t('ja', 'page.now'), t('en', 'page.now'));
  // An unknown language is treated as the default (Indonesian), which is what
  // `normalizeLang` has always done for a saved setting it cannot read.
  assert.equal(t('xx', 'page.now'), t(DEFAULT_LANG, 'page.now'));
});

test('the setup screen offers all five, each naming itself', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const control = html.slice(html.indexOf('id="lang-control"'), html.indexOf('</div>', html.indexOf('id="lang-control"')));
  for (const [value, label] of [['id', 'Indonesia'], ['en', 'English'], ['es', 'Español'], ['pt', 'Português'], ['ja', '日本語']]) {
    assert.ok(control.includes(`data-value="${value}"`), `${value} button`);
    assert.ok(control.includes(label), `${label} label`);
  }
});
