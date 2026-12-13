/**
 * narration.js — the spoken script in the voice's own language.
 *
 * The on-screen text only exists in Indonesian and English, and the narration
 * used to borrow those strings whatever voice was chosen: a Japanese voice read
 * an English sentence. Every language in the voice menu now has its own short
 * script instead (see `narration-packs-*.js`), built from the same numbers that
 * the page already shows.
 *
 * Indonesian and English keep using the long, hand-written i18n scripts —
 * `narrationFor` from `tts.js` — because those two are the product's own
 * languages. The packs cover the other 29.
 *
 * A pack is an array of strings in a fixed order, which keeps the tables
 * readable and lets the tests check every language at once. The wind unit is
 * spelled out per language ("kilometers per hour", "キロメートル毎時") because a
 * neural voice handed "km/h" reads it letter by letter.
 */

import { t } from './i18n.js';
import { spokenPlace } from './pronounce.js';
import { narrationFor as baseNarration } from './tts.js';
import { formatAlertTime, gdacsEventName } from './alerts.js';
import { ASIA } from './narration-packs-asia.js';
import { WESTERN } from './narration-packs-western.js';
import { NORTHERN } from './narration-packs-northern.js';
import { OTHER } from './narration-packs-other.js';

/** Field order inside one pack. Keep `narration-packs-*.js` in this order. */
export const PACK_FIELDS = [
  'greeting',
  'current',
  'today',
  'tonight',
  'tomorrow',
  'tomorrowNight',
  'outlook',
  'almanac',
  'air',
  'airUnavailable',
  'radar',
  'radarZoom',
  'alert',
  'alertUntil',
  'unavailable',
  'kmh', // spoken wind unit, so "km/h" is not read out letter by letter
  'mph',
];

/** How much of a CAP document is spoken: enough for the instructions, not the
 *  whole legal preamble a few issuing offices attach. */
export const ALERT_SPEECH_CHARS = 600;

/** WMO condition codes in the order each pack lists them, then `na`. */
export const PACK_CONDS = [
  0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67,
  71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99, 'na',
];

/** How many strings one pack holds. */
export const PACK_LENGTH = PACK_FIELDS.length + PACK_CONDS.length;

/** Turn the flat array into `{ greeting, current, …, cond: {…} }`. */
export function expandPack(rows) {
  if (!Array.isArray(rows) || rows.length !== PACK_LENGTH) return null;
  const pack = {};
  PACK_FIELDS.forEach((field, index) => {
    pack[field] = String(rows[index] ?? '');
  });
  pack.cond = {};
  PACK_CONDS.forEach((code, index) => {
    pack.cond[code] = String(rows[PACK_FIELDS.length + index] ?? '');
  });
  return pack;
}

const RAW = { ...ASIA, ...WESTERN, ...NORTHERN, ...OTHER };

/** Every language that has its own script. */
export const NARRATION_PACKS = Object.fromEntries(
  Object.entries(RAW).map(([lang, rows]) => [lang, expandPack(rows)]),
);

/** `ja-JP` → `ja`; `nb` and `no` are the same pack. */
export function narrationLang(lang) {
  const base = String(lang || '').toLowerCase().split(/[-_]/)[0];
  if (base === 'nb' || base === 'nn') return 'no';
  return base;
}

/** Is this language spoken from a pack (rather than the id/en scripts)? */
export function hasNarrationPack(lang) {
  const pack = NARRATION_PACKS[narrationLang(lang)];
  return Boolean(pack);
}

/** Languages the voice menu can narrate in, for the setup hint. */
export function packedLanguages() {
  return Object.keys(NARRATION_PACKS);
}

function fill(template, vars) {
  let text = String(template || '');
  for (const [name, value] of Object.entries(vars)) {
    text = text.replaceAll(`{${name}}`, String(value ?? ''));
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** The condition as a word the voice can say, straight from the pack. */
export function conditionWord(code, lang) {
  const pack = NARRATION_PACKS[narrationLang(lang)];
  if (!pack) return '';
  const key = code === null || code === undefined ? 'na' : Number(code);
  return pack.cond[key] || pack.cond.na || '';
}

/** Greeting line ("the weather in {place}"). */
export function greetingFor(lang, place) {
  const said = spokenPlace(place, lang);
  const pack = NARRATION_PACKS[narrationLang(lang)];
  if (!pack) return t(lang, 'tts.greeting', { place: said });
  return fill(pack.greeting, { place: said });
}

/**
 * The script for one page.
 *
 * @param {string} page   segment id, e.g. 'current-page'
 * @param {object} vm     view model built for this narration language
 * @param {string} lang   voice language (`ja`, `pt-BR`, …)
 * @param {object} extra  { alerts, almanac, air }
 */
export function narrationFor(page, vm, lang, extra = {}) {
  const pack = NARRATION_PACKS[narrationLang(lang)];
  if (!pack) return baseNarration(page, vm, lang, extra);

  const p = String(page || '');
  const place = spokenPlace(vm?.place, lang);
  const current = vm?.current || {};
  const imperial = String(current.windUnit || '').includes('mph');
  const wind = [current.windSpeed, imperial ? pack.mph : pack.kmh].filter(Boolean).join(' ');
  const currentVars = {
    condition: conditionWord(current.code, lang),
    temp: current.temp ?? '',
    feels: current.feels ?? '',
    humidity: current.humidity ?? '',
    wind,
  };

  const dayVars = (day) => ({
    condition: conditionWord(day?.code, lang),
    max: day?.max ?? '',
    min: day?.min ?? '',
    pop: day?.pop ?? 0,
  });

  if (p === 'current-page') return fill(pack.current, currentVars);
  if (p === 'today-page') return fill(pack.today, dayVars(vm?.today));
  if (p === 'tonight-page') return fill(pack.tonight, dayVars(vm?.tonight));
  if (p === 'tomorrow-page') return fill(pack.tomorrow, dayVars(vm?.tomorrow));
  if (p === 'tomorrow-night-page') return fill(pack.tomorrowNight, dayVars(vm?.tomorrowNight));
  if (p === '7day-page') return fill(pack.outlook, { place });
  if (p === 'almanac-page') {
    const almanac = extra.almanac || vm?.almanac || {};
    return fill(pack.almanac, {
      sunrise: almanac.sunrise || '—',
      sunset: almanac.sunset || '—',
      daylight: almanac.daylight || '—',
    });
  }
  if (p === 'air-page') {
    const air = extra.air;
    if (!air || air.aqi === null || air.aqi === undefined) return pack.airUnavailable;
    return fill(pack.air, { aqi: air.aqi });
  }
  if (p === 'radar-page') return pack.radar;
  if (p === 'zoomed-radar-page') return pack.radarZoom;
  if (p === 'single-alert-page' || p === 'multiple-alerts-page') {
    const alert = extra.alerts?.[0];
    if (!alert) return '';
    const time = formatAlertTime(alert.ends || alert.expires, lang);
    const event = alert.source === 'GDACS' && alert.eventType
      ? gdacsEventName(alert.eventType, lang)
      : alert.event || '';
    const opening = fill(pack.alert, {
      event,
      area: alert.area ? `${alert.area}. ` : '',
      until: time ? fill(pack.alertUntil, { time }) : '',
    });
    // Then the issuing office's own words: the instruction first (that is the
    // part a viewer must act on), then the description. Trimmed to a length a
    // broadcast can actually read, and with the whitespace CAP files are full
    // of collapsed into sentences.
    const clean = (value) => String(value || '').replace(/\s+/g, ' ').trim();
    const body = [clean(alert.instruction), clean(alert.description)]
      .filter(Boolean)
      .join(' ')
      .slice(0, ALERT_SPEECH_CHARS);
    return body ? `${opening} ${body}` : opening;
  }
  return '';
}
