import test from 'node:test';
import assert from 'node:assert/strict';

import {
  NARRATION_PACKS,
  PACK_CONDS,
  PACK_FIELDS,
  PACK_LENGTH,
  conditionWord,
  greetingFor,
  hasNarrationPack,
  narrationFor,
  narrationLang,
  packedLanguages,
} from '../js/narration.js';
import { STATIC_VOICES } from '../js/voices.js';
import { t } from '../js/i18n.js';
import { buildViewModel } from '../js/weather.js';
import { generateDemoForecast } from '../js/demo.js';

/* Indonesian and English are written by hand in i18n.js; every other voice in
   the menu used to borrow English words, which is what this feature fixes. */

const REQUIRED = {
  greeting: ['{place}'],
  current: ['{condition}', '{temp}', '{feels}', '{humidity}', '{wind}'],
  today: ['{condition}', '{max}', '{min}', '{pop}'],
  tonight: ['{condition}', '{min}', '{pop}'],
  tomorrow: ['{condition}', '{max}', '{min}', '{pop}'],
  tomorrowNight: ['{condition}', '{min}', '{pop}'],
  outlook: ['{place}'],
  almanac: ['{sunrise}', '{sunset}', '{daylight}'],
  air: ['{aqi}'],
  airUnavailable: [],
  radar: [],
  radarZoom: [],
  alert: ['{event}', '{area}', '{until}'],
  alertUntil: ['{time}'],
  unavailable: [],
};

const VM = {
  place: { name: 'Palembang' },
  current: { code: 61, temp: '31', feels: '36', humidity: 78, windSpeed: '12', windUnit: 'km/h' },
  today: { code: 3, max: '33', min: '24', pop: 70 },
  tonight: { code: 61, max: '30', min: '24', pop: 60 },
  tomorrow: { code: 2, max: '32', min: '25', pop: 40 },
  tomorrowNight: { code: 1, max: '31', min: '25', pop: 20 },
  almanac: { sunrise: '05:58', sunset: '18:12', daylight: '12:14' },
};

const LANGUAGES = [...new Set(STATIC_VOICES.map((voice) => narrationLang(voice.language || voice.locale)))].sort();

test('every voice language is spoken in its own language', () => {
  const missing = LANGUAGES.filter((lang) => !['id', 'en'].includes(lang) && !hasNarrationPack(lang));
  assert.deepEqual(missing, [], 'these voices would still read English');
  assert.equal(packedLanguages().length, LANGUAGES.length - 2);
});

test('a pack holds one string for every field and every condition', () => {
  for (const [lang, pack] of Object.entries(NARRATION_PACKS)) {
    assert.ok(pack, `${lang} expands to a pack`);
    assert.equal(PACK_FIELDS.length + PACK_CONDS.length, PACK_LENGTH);
    for (const field of PACK_FIELDS) {
      assert.ok(pack[field] && pack[field].trim(), `${lang}.${field} is empty`);
    }
    for (const code of PACK_CONDS) {
      assert.ok(pack.cond[code] && pack.cond[code].trim(), `${lang} has no word for code ${code}`);
    }
  }
});

test('every template keeps the values it has to say', () => {
  for (const [lang, pack] of Object.entries(NARRATION_PACKS)) {
    for (const [field, placeholders] of Object.entries(REQUIRED)) {
      for (const placeholder of placeholders) {
        assert.ok(pack[field].includes(placeholder), `${lang}.${field} lost ${placeholder}`);
      }
    }
  }
});

test('a rendered page reads as a sentence, not as a template', () => {
  for (const lang of packedLanguages()) {
    const current = narrationFor('current-page', VM, lang);
    assert.ok(current.length > 10, `${lang} current page is too short: ${current}`);
    assert.ok(current.includes('31'), `${lang} must say the temperature: ${current}`);
    assert.ok(!current.includes('{'), `${lang} left a placeholder: ${current}`);
    assert.ok(!/undefined|null|NaN/.test(current), `${lang} leaked a value: ${current}`);

    const greeting = greetingFor(lang, 'Palembang');
    assert.ok(greeting.includes('Palembang'), `${lang} greeting names the city`);
    assert.notEqual(greeting, t('en', 'tts.greeting', { place: 'Palembang' }), `${lang} is not English`);
  }
});

test('the wind unit is a spoken phrase, not a slash', () => {
  for (const [lang, pack] of Object.entries(NARRATION_PACKS)) {
    for (const field of ['kmh', 'mph']) {
      assert.ok(pack[field].length > 3, `${lang}.${field} is too short`);
      assert.ok(!pack[field].includes('/'), `${lang}.${field} would be read out as a slash: ${pack[field]}`);
    }
  }
  const metric = narrationFor('current-page', VM, 'ja');
  assert.ok(metric.includes('キロメートル毎時'), metric);
  const imperial = narrationFor('current-page', { ...VM, current: { ...VM.current, windUnit: 'mph' } }, 'ja');
  assert.ok(imperial.includes('マイル毎時'), imperial);
});

test('the condition is translated, and an unknown code still speaks', () => {
  assert.equal(conditionWord(61, 'ja'), '弱い雨');
  assert.equal(conditionWord(61, 'de'), 'Leichter Regen');
  assert.equal(conditionWord(61, 'es'), 'Lluvia ligera');
  assert.equal(conditionWord(null, 'fr'), 'Inconnu');
  assert.equal(conditionWord(1234, 'fr'), 'Inconnu');

  const unknown = narrationFor('current-page', { ...VM, current: { ...VM.current, code: null } }, 'ja');
  assert.ok(unknown.includes('不明'), unknown);
});

test('Indonesian and English keep their long, hand-written script', () => {
  for (const lang of ['id', 'en']) {
    assert.equal(hasNarrationPack(lang), false, `${lang} uses i18n`);
    assert.equal(
      narrationFor('current-page', VM, lang),
      t(lang, 'tts.current', { condition: '', temp: '31', feels: '36', humidity: 78, wind: '' }),
    );
    assert.equal(greetingFor(lang, 'Palembang'), t(lang, 'tts.greeting', { place: 'Palembang' }));
  }
});

test('a regional voice finds its language', () => {
  assert.equal(narrationLang('pt-BR'), 'pt');
  assert.equal(narrationLang('zh-CN'), 'zh');
  assert.equal(narrationLang('nb-NO'), 'no');
  assert.equal(narrationLang('nn'), 'no');
  assert.equal(narrationLang(''), '');
  assert.equal(hasNarrationPack('de-AT'), true);
});

test('the pages that only speak one line still do', () => {
  const alert = narrationFor('single-alert-page', VM, 'ja', {
    alerts: [{ event: 'Flash Flood Warning', area: 'Musi River', ends: '2026-12-11T20:00:00Z' }],
  });
  assert.ok(alert.includes('気象警報'), alert);
  assert.ok(alert.includes('Flash Flood Warning'), alert);

  assert.equal(narrationFor('radar-page', VM, 'ko'), NARRATION_PACKS.ko.radar);
  assert.equal(narrationFor('air-page', VM, 'es', { air: { aqi: 42 } }), 'Índice de calidad del aire 42.');
  assert.equal(narrationFor('air-page', VM, 'es', { air: null }), NARRATION_PACKS.es.airUnavailable);
  assert.equal(narrationFor('unknown-page', VM, 'es'), '');
});

test('a real view model feeds the packs without any conversion', () => {
  const place = { name: 'Palembang', lat: -2.9909, lon: 104.7565, region: 'South Sumatra', country: 'Indonesia' };
  const raw = generateDemoForecast(place);
  // The app builds this view model for the voice's language; the labels stay
  // Indonesian for languages without an interface, but the numbers are what a
  // pack speaks.
  const vm = buildViewModel(raw, { lang: 'id', units: 'metric', place });

  const japanese = narrationFor('current-page', vm, 'ja');
  assert.ok(/[ぁ-んァ-ヶ一-龥]/.test(japanese), `not Japanese: ${japanese}`);
  assert.ok(japanese.includes(String(vm.current.temp)), `no temperature: ${japanese}`);
  assert.ok(!/[{}]/.test(japanese), `placeholder left: ${japanese}`);

  for (const page of ['today-page', 'tonight-page', 'tomorrow-page', 'tomorrow-night-page', 'almanac-page']) {
    const script = narrationFor(page, vm, 'de');
    assert.ok(script.length > 5, `${page} is empty`);
    assert.ok(!/[{}]/.test(script), `${page} left a placeholder: ${script}`);
    assert.ok(!/—/.test(script), `${page} shows a missing value: ${script}`);
  }

  const german = narrationFor('today-page', vm, 'de');
  assert.ok(german.includes(String(vm.today.max)), `no high: ${german}`);
  assert.ok(german.includes(conditionWord(vm.today.code, 'de')), `names the condition: ${german}`);
});

test('an Indonesian place is respelled for the voice, not for the screen', () => {
  const place = { name: 'Palembang', countryCode: 'ID' };
  const local = { ...VM, place };
  // English vowels turn "Palembang" into "Pelimbang"; the voice gets a spelling
  // it can pronounce while the page keeps showing the real name.
  assert.ok(narrationFor('7day-page', local, 'en').includes('Pah-lehm-bahng'));
  assert.ok(greetingFor('en', place).includes('Pah-lehm-bahng'));
  // Indonesian already reads the spelling correctly.
  assert.ok(narrationFor('7day-page', local, 'id').includes('Palembang'));
  // A city abroad is spelled for its own language — leave it alone.
  const abroad = { ...VM, place: { name: 'New York', countryCode: 'US' } };
  assert.ok(narrationFor('7day-page', abroad, 'en').includes('New York'));
});
