/**
 * alerts.js — alert products, modelled on real EAS/CAP practice.
 *
 * The wording, the SAME three letter event codes and the header layout follow
 * the EASyPLUS style used by EAS simulators (see the EASyWEB project): an alert
 * is a CAP product that also has a SAME code, an originator, a validity window
 * and a sender. Everything here is pure so it can be unit tested.
 */

import { t } from './i18n.js';

/** NWS/CAP event name → SAME three letter event code. */
export const EAS_EVENT_CODES = Object.freeze({
  'Tornado Warning': 'TOR',
  'Tornado Watch': 'TOA',
  'Severe Thunderstorm Warning': 'SVR',
  'Severe Thunderstorm Watch': 'SVA',
  'Flash Flood Warning': 'FFW',
  'Flash Flood Watch': 'FFA',
  'Flash Flood Statement': 'FFS',
  'Flood Warning': 'FLW',
  'Flood Watch': 'FLA',
  'Flood Advisory': 'FLS',
  'Winter Storm Warning': 'WSW',
  'Winter Storm Watch': 'WSA',
  'Winter Weather Advisory': 'WSW',
  'Blizzard Warning': 'BZW',
  'Ice Storm Warning': 'WSW',
  'High Wind Warning': 'HWW',
  'High Wind Watch': 'HWA',
  'Wind Advisory': 'HWW',
  'Dust Storm Warning': 'DSW',
  'Dust Storm Watch': 'DSA',
  'Hurricane Warning': 'HUW',
  'Hurricane Watch': 'HUA',
  'Tropical Storm Warning': 'TRW',
  'Tropical Storm Watch': 'TRA',
  'Storm Surge Warning': 'SSW',
  'Storm Surge Watch': 'SSA',
  'Extreme Wind Warning': 'EWW',
  'Fire Warning': 'FRW',
  'Red Flag Warning': 'FRW',
  'Freeze Warning': 'FZW',
  'Frost Advisory': 'FZW',
  'Heat Advisory': 'HZW',
  'Excessive Heat Warning': 'HZW',
  'Excessive Heat Watch': 'HZA',
  'Special Weather Statement': 'SPS',
  'Coastal Flood Warning': 'CFW',
  'Coastal Flood Watch': 'CFA',
  'Avalanche Warning': 'AVW',
  'Avalanche Watch': 'AVA',
  'Tsunami Warning': 'TSW',
  'Tsunami Watch': 'TSA',
  'Earthquake Warning': 'EQW',
  'Volcano Warning': 'VOW',
  'Civil Emergency Message': 'CEM',
  'Shelter In Place Warning': 'SPW',
  'Evacuation Immediate': 'EVI',
  'Snow Squall Warning': 'SQW',
  'Cold Weather Advisory': 'HZW',
});

/** GDACS event types → the event name shown on the alert page. */
export const GDACS_EVENTS = Object.freeze({
  TC: { id: 'Siklon Tropis', en: 'Tropical Cyclone' },
  FL: { id: 'Banjir', en: 'Flood' },
  WF: { id: 'Kebakaran Hutan', en: 'Wildfire' },
  DR: { id: 'Kekeringan', en: 'Drought' },
  EQ: { id: 'Gempa Bumi', en: 'Earthquake' },
  VO: { id: 'Gunung Berapi', en: 'Volcano' },
  TS: { id: 'Tsunami', en: 'Tsunami' },
});

/** Severity ordering used to decide which alert leads the program. */
export const SEVERITY_RANK = Object.freeze({
  extreme: 4,
  severe: 3,
  moderate: 2,
  minor: 1,
  unknown: 0,
});

export function eventCode(event) {
  const key = String(event || '').trim();
  if (EAS_EVENT_CODES[key]) return EAS_EVENT_CODES[key];
  const lowered = key.toLowerCase();
  const match = Object.keys(EAS_EVENT_CODES).find((name) => name.toLowerCase() === lowered);
  return match ? EAS_EVENT_CODES[match] : null;
}

export function severityRank(alert) {
  const value = String(alert?.severity || '').toLowerCase();
  if (SEVERITY_RANK[value] !== undefined) return SEVERITY_RANK[value];
  // GDACS style levels arrive as "Red"/"Orange"/"Green".
  if (value === 'red') return 4;
  if (value === 'orange') return 3;
  if (value === 'green') return 2;
  return 0;
}

function timeValue(value) {
  const stamp = Date.parse(value || '');
  return Number.isFinite(stamp) ? stamp : Infinity;
}

/**
 * Most serious first, then the one that expires soonest, then the newest.
 * Alerts without a severity keep their order behind the classified ones.
 */
export function sortAlerts(alerts) {
  return [...(alerts || [])].sort((a, b) => {
    const bySeverity = severityRank(b) - severityRank(a);
    if (bySeverity !== 0) return bySeverity;
    const byExpiry = timeValue(a.ends || a.expires) - timeValue(b.ends || b.expires);
    if (Number.isFinite(byExpiry) && byExpiry !== 0) return byExpiry;
    return timeValue(b.onset || b.sent) - timeValue(a.onset || a.sent);
  });
}

export function gdacsEventName(type, lang = 'id') {
  const entry = GDACS_EVENTS[String(type || '').toUpperCase()];
  if (!entry) return lang === 'en' ? 'Natural hazard' : 'Bencana alam';
  return lang === 'en' ? entry.en : entry.id;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

/** SAME purge time: minutes written as hhmm, 15 min steps, 15 min … 60 h. */
export function samePurgeTime(minutes) {
  const clamped = Math.min(3600, Math.max(15, Math.round(Number(minutes) / 15) * 15));
  const hours = Math.floor(clamped / 60);
  const rest = clamped % 60;
  return `${pad2(hours)}${pad2(rest)}`;
}

/** Day of year, 1-based, in the same timezone the header uses (UTC). */
export function dayOfYear(date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.floor((date.getTime() - start) / 86400000) + 1;
}

/** Eight character SAME sender, e.g. "KLWX/NWS". */
export function senderCode(alert) {
  const explicit = String(alert?.callsign || '').trim().toUpperCase();
  if (/^[A-Z0-9/]{8}$/.test(explicit)) return explicit;
  const letters = String(alert?.sender || alert?.senderName || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (letters.length >= 4) return `${letters.slice(0, 4)}/NWS`;
  return 'NWS/NWS';
}

/**
 * Build the SAME header line for an alert:
 * ZCZC-ORG-EEE-PSSCCC+TTTT-JJJHHMM-LLLLLLLL-
 */
export function sameHeader(alert, now = new Date()) {
  if (!alert) return '';
  const code = eventCode(alert.event) || String(alert.easCode || 'SVR').toUpperCase();
  const codes = Array.isArray(alert.sameCodes) && alert.sameCodes.length
    ? alert.sameCodes.filter((value) => /^\d{6}$/.test(String(value))).slice(0, 5)
    : ['000000'];
  const issued = new Date(alert.onset || alert.sent || alert.published || now);
  const issuedAt = Number.isNaN(issued.getTime()) ? now : issued;
  const endsRaw = alert.ends || alert.expires;
  const ends = endsRaw ? new Date(endsRaw) : null;
  const minutes = ends && !Number.isNaN(ends.getTime())
    ? (ends.getTime() - issuedAt.getTime()) / 60000
    : 60;
  const stamp = `${String(dayOfYear(issuedAt)).padStart(3, '0')}${pad2(issuedAt.getUTCHours())}${pad2(issuedAt.getUTCMinutes())}`;
  return `ZCZC-WXR-${code}-${(codes.length ? codes : ['000000']).join('-')}+${samePurgeTime(minutes)}-${stamp}-${senderCode(alert)}-`;
}

/** Human readable validity, e.g. "until 6:00 PM". */
export function formatAlertTime(value, lang = 'id') {
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(lang === 'en' ? 'en-US' : 'id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * CAP severity in the viewer's language.
 *
 * The EAS bar used to print the raw English word, so a Japanese page read
 * "レベル SEVERE" — half translated, which looks like a broken page rather than
 * a deliberately bilingual one.
 *
 * @param {string} level  CAP severity (`Extreme`, `Severe`, …)
 * @param {string} lang   interface language
 */
export function severityLabel(level, lang = 'id') {
  const known = ['extreme', 'severe', 'moderate', 'minor'];
  const key = String(level || '').toLowerCase();
  return t(lang, known.includes(key) ? `severity.${key}` : 'severity.unknown');
}
