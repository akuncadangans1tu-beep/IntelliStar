/**
 * weather.js — pure weather logic (no DOM, no network).
 *
 * Converts a raw Open-Meteo forecast response into the view model used by the
 * IntelliStar sequence, in Indonesian or English, metric or imperial.
 * Keeping this module pure makes it unit-testable with `node --test`.
 */

import { normalizeLang, t } from './i18n.js';

/* ------------------------------------------------------------------ *
 * WMO weather codes → IntelliStar / TWC condition icons
 * ------------------------------------------------------------------ */

const ICONS = {
  0: ['sunny', 'nt_clear'],
  1: ['mostlysunny', 'nt_mostlysunny'],
  2: ['partlycloudy', 'nt_partlycloudy'],
  3: ['cloudy', 'nt_cloudy'],
  45: ['fog', 'nt_fog'],
  48: ['fog', 'nt_fog'],
  51: ['chancerain', 'nt_chancerain'],
  53: ['rain', 'nt_rain'],
  55: ['rain', 'nt_rain'],
  56: ['sleet', 'nt_sleet'],
  57: ['sleet', 'nt_sleet'],
  61: ['chancerain', 'nt_chancerain'],
  63: ['rain', 'nt_rain'],
  65: ['rain', 'nt_rain'],
  66: ['sleet', 'nt_sleet'],
  67: ['sleet', 'nt_sleet'],
  71: ['snow', 'nt_snow'],
  73: ['snow', 'nt_snow'],
  75: ['snow', 'nt_snow'],
  77: ['flurries', 'nt_flurries'],
  80: ['chancerain', 'nt_chancerain'],
  81: ['rain', 'nt_rain'],
  82: ['rain', 'nt_rain'],
  85: ['chancesnow', 'nt_chancesnow'],
  86: ['snow', 'nt_snow'],
  95: ['tstorms', 'nt_tstorms'],
  96: ['tstorms', 'nt_tstorms'],
  99: ['tstorms', 'nt_tstorms'],
};

/** Rank used to pick the "worst" condition of a set of hours. */
const SEVERITY = {
  0: 0, 1: 1, 2: 2, 3: 3, 45: 4, 48: 5,
  51: 6, 53: 7, 55: 8, 56: 9, 57: 10,
  61: 11, 63: 12, 65: 13, 66: 14, 67: 15,
  71: 16, 73: 17, 75: 18, 77: 19,
  80: 20, 81: 21, 82: 22, 85: 23, 86: 24,
  95: 25, 96: 26, 99: 27,
};

const KIND = {
  0: 'clear', 1: 'clear', 2: 'cloudy', 3: 'cloudy',
  45: 'fog', 48: 'fog',
  51: 'rain', 53: 'rain', 55: 'rain', 56: 'sleet', 57: 'sleet',
  61: 'rain', 63: 'rain', 65: 'rain', 66: 'sleet', 67: 'sleet',
  71: 'snow', 73: 'snow', 75: 'snow', 77: 'snow',
  80: 'rain', 81: 'rain', 82: 'rain', 85: 'snow', 86: 'snow',
  95: 'storm', 96: 'storm', 99: 'storm',
};

export function normalizeCode(code) {
  const n = Number(code);
  return Number.isFinite(n) && ICONS[n] ? n : null;
}

export function conditionText(code, lang) {
  const c = normalizeCode(code);
  return t(lang, c === null ? 'wx.na' : `wx.${c}`);
}

export function conditionShort(code, lang) {
  const c = normalizeCode(code);
  if (c === null) return t(lang, 'wx.na');
  return t(lang, `wxs.${c}`) === `wxs.${c}` ? conditionText(c, lang) : t(lang, `wxs.${c}`);
}

export function conditionIcon(code, isDay = true) {
  const c = normalizeCode(code);
  if (c === null) return isDay ? 'unknown' : 'nt_unknown';
  return ICONS[c][isDay ? 0 : 1];
}

export function conditionSeverity(code) {
  const c = normalizeCode(code);
  return c === null ? 0 : SEVERITY[c];
}

export function weatherKind(code) {
  const c = normalizeCode(code);
  return c === null ? 'cloudy' : KIND[c];
}

/** Split a condition into at most two balanced lines for the 7-day boxes. */
export function conditionLines(text) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (words.length <= 1) return text;
  const mid = Math.ceil(words.length / 2);
  const first = escapeHtml(words.slice(0, mid).join(' '));
  const second = escapeHtml(words.slice(mid).join(' '));
  return `${first}<br>${second}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/* ------------------------------------------------------------------ *
 * Unit conversions (the normalized model always receives metric input)
 * ------------------------------------------------------------------ */

export const cToF = (c) => c * 9 / 5 + 32;
export const kmhToMph = (kmh) => kmh * 0.621371;
export const kmToMiles = (km) => km * 0.621371;
export const hpaToInHg = (hpa) => hpa * 0.02953;

export function formatTemp(celsius, units, { withDegree = true } = {}) {
  if (!Number.isFinite(celsius)) return '--';
  const value = units === 'imperial' ? cToF(celsius) : celsius;
  return `${Math.round(value)}${withDegree ? '°' : ''}`;
}

export function formatWind(kmh, units) {
  if (!Number.isFinite(kmh)) return '--';
  const value = units === 'imperial' ? kmhToMph(kmh) : kmh;
  return String(Math.round(value));
}

export function windUnitLabel(units, lang) {
  return units === 'imperial' ? t(lang, 'unit.mph') : t(lang, 'unit.kmh');
}

export function formatVisibility(km, units) {
  if (!Number.isFinite(km)) return '--';
  const value = units === 'imperial' ? kmToMiles(km) : km;
  if (value >= 10) return String(Math.round(value));
  if (value >= 1) return value.toFixed(1).replace(/\.0$/, '');
  return value.toFixed(1);
}

export function formatPressure(hpa, units, lang = 'id') {
  if (!Number.isFinite(hpa)) return { value: '--', unit: '' };
  if (units === 'imperial') {
    return { value: hpaToInHg(hpa).toFixed(2), unit: t(lang, 'unit.inhg') };
  }
  return { value: String(Math.round(hpa)), unit: t(lang, 'unit.hpa') };
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function compassPoint(degrees) {
  if (!Number.isFinite(degrees)) return 'N';
  return COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];
}

export function windDirection(degrees, lang) {
  return t(lang, `dir.${compassPoint(degrees)}`);
}

/* ------------------------------------------------------------------ *
 * Raw data helpers
 * ------------------------------------------------------------------ */

/** Index of the hourly entry closest to the current observation. */
export function hourIndex(raw) {
  const times = raw?.hourly?.time;
  if (!Array.isArray(times) || times.length === 0) return -1;
  const currentTime = raw?.current?.time;
  if (currentTime) {
    const prefix = String(currentTime).slice(0, 13);
    const exact = times.findIndex((time) => String(time).slice(0, 13) === prefix);
    if (exact >= 0) return exact;
    const target = Date.parse(currentTime);
    if (Number.isFinite(target)) {
      let best = -1;
      let bestDelta = Infinity;
      times.forEach((time, i) => {
        const delta = Math.abs(Date.parse(time) - target);
        if (delta < bestDelta) {
          bestDelta = delta;
          best = i;
        }
      });
      return best;
    }
  }
  return 0;
}

function hourlyAt(raw, key, index) {
  const value = raw?.hourly?.[key]?.[index];
  return Number.isFinite(value) ? value : undefined;
}

function dailyAt(raw, key, index) {
  const value = raw?.daily?.[key]?.[index];
  return Number.isFinite(value) ? value : undefined;
}

/** Worst condition among the evening hours (18:00–23:00) of a date. */
export function eveningCode(raw, dateISO) {
  const times = raw?.hourly?.time || [];
  const codes = raw?.hourly?.weather_code || [];
  let worst = null;
  let worstRank = -1;
  for (let i = 0; i < times.length; i += 1) {
    const time = String(times[i]);
    if (!time.startsWith(dateISO)) continue;
    const hour = Number(time.slice(11, 13));
    if (hour < 18 || hour > 23) continue;
    const code = normalizeCode(codes[i]);
    if (code === null) continue;
    const rank = SEVERITY[code];
    if (rank > worstRank) {
      worstRank = rank;
      worst = code;
    }
  }
  if (worst !== null) return worst;
  const index = raw?.daily?.time?.indexOf(dateISO);
  if (index >= 0) return normalizeCode(raw?.daily?.weather_code?.[index]);
  return normalizeCode(raw?.current?.weather_code);
}

function pressureTrend(raw, index) {
  const series = raw?.hourly?.pressure_msl;
  if (!Array.isArray(series) || index < 3) return '';
  const nowValue = series[index];
  const before = series[index - 3];
  if (!Number.isFinite(nowValue) || !Number.isFinite(before)) return '';
  const delta = nowValue - before;
  if (delta > 1) return '▲';
  if (delta < -1) return '▼';
  return '';
}

/* ------------------------------------------------------------------ *
 * Narratives
 * ------------------------------------------------------------------ */

function narrativeFor(kind, day, lang, placeName) {
  const condition = day.text.toLowerCase();
  const params = {
    place: placeName,
    condition,
    max: `${day.max}°`,
    min: `${day.min}°`,
    pop: day.pop ?? 0,
    wind: `${day.windSpeed} ${day.windUnit}`,
    dir: day.windDir,
  };

  if (kind === 'today') {
    let text = t(lang, 'narrative.today', params);
    if (day.windSpeed >= 15) text += ` ${t(lang, 'narrative.today.wind', params)}`;
    return text;
  }
  if (kind === 'tonight') return t(lang, 'narrative.tonight', params);
  if (kind === 'tomorrow') return t(lang, 'narrative.tomorrow', params);
  if (kind === 'tomorrowNight') return t(lang, 'narrative.tomorrowNight', params);
  return t(lang, 'narrative.generic', params);
}

/* ------------------------------------------------------------------ *
 * View-model builder
 * ------------------------------------------------------------------ */

/**
 * @param {object} raw   Raw Open-Meteo forecast JSON
 * @param {object} opts  { lang, units, place, now }
 */
/* ------------------------------------------------------------------ *
 * Regional map model
 * ------------------------------------------------------------------ */

/**
 * Turn the centre place + nearby cities + their current conditions into what
 * the regional map draws. Points without a temperature are dropped.
 *
 * @param {{center:{name:string,lat:number,lon:number}, cities:Array<object>}} input
 * @param {{units?:string, lang?:string, forecasts?:Array<object>}} opts
 */
export function buildRegionalModel(input, opts = {}) {
  const units = opts.units === 'imperial' ? 'imperial' : 'metric';
  const lang = normalizeLang(opts.lang);
  const forecasts = opts.forecasts || [];
  const center = input?.center || {};
  const points = [];

  const centreForecast = forecasts[0] || {};
  const centreCurrent = centreForecast.current || {};
  if (Number.isFinite(centreCurrent.temperature_2m)) {
    const code = normalizeCode(centreCurrent.weather_code) ?? 3;
    points.push({
      name: center.name || '',
      lat: Number(center.lat),
      lon: Number(center.lon),
      temp: formatTemp(centreCurrent.temperature_2m, units),
      code,
      icon: conditionIcon(code, centreCurrent.is_day !== 0),
      text: conditionText(code, lang),
      center: true,
    });
  }

  (input?.cities || []).forEach((city, index) => {
    const current = forecasts[index + 1]?.current || {};
    if (!Number.isFinite(current.temperature_2m)) return;
    const code = normalizeCode(current.weather_code) ?? 3;
    points.push({
      name: city.name,
      lat: Number(city.lat),
      lon: Number(city.lon),
      temp: formatTemp(current.temperature_2m, units),
      code,
      icon: conditionIcon(code, current.is_day !== 0),
      text: conditionText(code, lang),
      center: false,
    });
  });

  return { points, units, lang };
}

/* ------------------------------------------------------------------ *
 * Almanac & air quality — products borrowed from IntelliStar 1
 * ------------------------------------------------------------------ */

/** "2026-12-11T05:58" → "05:58" (id) / "5:58 AM" (en). */
function clockFromIso(iso, lang) {
  const match = String(iso || '').match(/T(\d{2}):(\d{2})/);
  if (!match) return '—';
  let hours = Number(match[1]);
  const minutes = match[2];
  if (lang === 'en') {
    const suffix = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${suffix}`;
  }
  return `${String(hours).padStart(2, '0')}:${minutes}`;
}

/** Daylight duration in seconds → "12 j 24 mnt" / "12 h 24 min". */
export function formatDaylight(seconds, lang = 'id') {
  if (!Number.isFinite(seconds)) return '—';
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const unit = { en: ['h', 'min'], es: ['h', 'min'], pt: ['h', 'min'], ja: ['時間', '分'] }[lang] || ['j', 'mnt'];
  return `${hours} ${unit[0]} ${minutes} ${unit[1]}`;
}

/** UV index band (WHO scale). */
export function uvBand(value, lang = 'id') {
  if (!Number.isFinite(value)) return { key: 'unknown', value: null, label: t(lang, 'uv.unknown') };
  const key = value < 3 ? 'low' : value < 6 ? 'moderate' : value < 8 ? 'high' : value < 11 ? 'veryHigh' : 'extreme';
  return { key, value: Math.round(value), label: t(lang, `uv.${key}`) };
}

/**
 * Almanac for today: sunrise, sunset, day length, the day's high/low and the
 * UV peak. IntelliStar 1 shows the same block (records need a climate database
 * we do not have for every place on Earth, so they are left out).
 */
export function buildAlmanac(raw, { lang = 'id', units = 'metric' } = {}) {
  const daily = raw?.daily || {};
  return {
    date: daily.time?.[0] || '',
    sunrise: clockFromIso(daily.sunrise?.[0], lang),
    sunset: clockFromIso(daily.sunset?.[0], lang),
    daylight: formatDaylight(daily.daylight_duration?.[0], lang),
    high: formatTemp(daily.temperature_2m_max?.[0], units),
    low: formatTemp(daily.temperature_2m_min?.[0], units),
    uv: uvBand(daily.uv_index_max?.[0], lang),
  };
}

/** US EPA AQI bands, exactly the six colours the IntelliStar 1 air page uses. */
export const AQI_SCALE = [
  { max: 50, key: 'good', color: '#00e400' },
  { max: 100, key: 'moderate', color: '#ffff00' },
  { max: 150, key: 'usg', color: '#ff7e00' },
  { max: 200, key: 'unhealthy', color: '#ff0000' },
  { max: 300, key: 'veryUnhealthy', color: '#8f3f97' },
  { max: Infinity, key: 'hazardous', color: '#7e0023' },
];

export function aqiCategory(aqi, lang = 'id') {
  if (!Number.isFinite(aqi)) {
    return { key: 'unknown', label: t(lang, 'aqi.unknown'), color: '#8ba5c3' };
  }
  const band = AQI_SCALE.find((entry) => aqi <= entry.max) || AQI_SCALE[AQI_SCALE.length - 1];
  return { key: band.key, label: t(lang, `aqi.${band.key}`), color: band.color };
}

/* Concentration that sits at the top of the "good" band, used to guess which
   pollutant is driving the index when only concentrations are available. */
const POLLUTANTS = [
  { key: 'pm2_5', label: 'PM2.5', limit: 12 },
  { key: 'pm10', label: 'PM10', limit: 54 },
  { key: 'ozone', label: 'O₃', limit: 70 },
  { key: 'nitrogen_dioxide', label: 'NO₂', limit: 53 },
  { key: 'sulphur_dioxide', label: 'SO₂', limit: 35 },
  { key: 'carbon_monoxide', label: 'CO', limit: 4400 },
];

/** Turn an Open-Meteo air-quality payload into what the page needs. */
export function buildAirQuality(payload, { lang = 'id' } = {}) {
  const current = payload?.current || {};
  const rawAqi = Number(current.us_aqi ?? current.european_aqi);
  const aqi = Number.isFinite(rawAqi) ? Math.round(rawAqi) : null;
  const pollutants = POLLUTANTS
    .map((entry) => ({ ...entry, value: Number(current[entry.key]) }))
    .filter((entry) => Number.isFinite(entry.value));
  const driver = pollutants
    .slice()
    .sort((a, b) => b.value / b.limit - a.value / a.limit)[0] || null;
  return {
    aqi,
    category: aqiCategory(aqi, lang),
    pollutants: pollutants.map(({ key, label, value }) => ({ key, label, value: Math.round(value) })),
    primary: driver ? { label: driver.label, value: Math.round(driver.value) } : null,
    time: current.time || '',
  };
}

/* ------------------------------------------------------------------ *
 * Hourly strip
 * ------------------------------------------------------------------ */

/**
 * The next `count` hours, ready for the on-air "Hourly" product.
 *
 * Open-Meteo already returns the whole series; the emulator only ever used the
 * single entry nearest "now". This turns the rest into the strip the reference
 * package airs: hour, icon, temperature and chance of precipitation.
 *
 * @param {object} raw Open-Meteo forecast payload (or the demo equivalent)
 * @param {{lang?: string, units?: string, count?: number, start?: number}} opts
 */
export function buildHourly(raw, { lang = 'id', units = 'metric', count = 12, start = null } = {}) {
  const times = raw?.hourly?.time;
  if (!Array.isArray(times) || times.length === 0) return [];
  const from = Number.isFinite(start) ? start : Math.max(hourIndex(raw), 0);
  const cells = [];
  for (let i = from; i < times.length && cells.length < count; i += 1) {
    const stamp = String(times[i]);
    const hour = Number(stamp.slice(11, 13));
    if (!Number.isFinite(hour)) continue;
    const code = normalizeCode(raw?.hourly?.weather_code?.[i]) ?? 3;
    const tempC = hourlyAt(raw, 'temperature_2m', i);
    const pop = Math.round(hourlyAt(raw, 'precipitation_probability', i) ?? 0);
    const dayFlag = raw?.hourly?.is_day?.[i];
    const isDay = dayFlag === undefined ? true : Boolean(dayFlag);
    cells.push({
      time: stamp,
      hour,
      label: hourLabel(hour, lang),
      code,
      text: conditionText(code, lang),
      icon: conditionIcon(code, isDay),
      isDay,
      tempC: Number.isFinite(tempC) ? tempC : null,
      temp: Number.isFinite(tempC) ? formatTemp(tempC, units, { withDegree: false }) : '--',
      pop: Math.min(100, Math.max(0, pop)),
    });
  }
  return cells;
}

/* ------------------------------------------------------------------ *
 * A year ago today
 *
 * Same calendar day, previous year — the date a viewer remembers, not a
 * rolling 365 days. 29 February has no twin, so it borrows the 28th rather
 * than pointing at a day that never existed.
 * ------------------------------------------------------------------ */

const MONTH_NAMES = {
  id: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  pt: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  ja: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
};

/** `'2025-12-11'` for a show airing on 2026-12-11. */
export function aYearAgo(date = new Date()) {
  const year = date.getFullYear() - 1;
  const month = date.getMonth();
  const day = date.getDate();
  const lastDay = new Date(year, month + 1, 0).getDate();
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}

/** `'11 Desember 2025'` — the way a date is read out loud. */
export function longDate(iso, lang = 'id') {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso || '';
  const [, year, month, day] = match;
  // Japanese writes the date largest unit first; the others put the day first.
  if (lang === 'ja') return `${year}年${Number(month)}月${Number(day)}日`;
  const names = MONTH_NAMES[lang] || MONTH_NAMES.en;
  const name = names[Number(month) - 1] || month;
  return `${Number(day)} ${name} ${year}`;
}

/**
 * Turn an Open-Meteo archive payload into one page: how the same day felt a
 * year ago.
 *
 * Archived data has no hourly "is_day" series, so the icon is the daytime one:
 * the page reports the day's high and low, not a moment.
 */
export function buildLastYear(raw, { lang = 'id', units = 'metric', date = '' } = {}) {
  const daily = raw?.daily || {};
  const code = normalizeCode(daily.weather_code?.[0]);
  const highC = daily.temperature_2m_max?.[0];
  const lowC = daily.temperature_2m_min?.[0];
  const precipMm = daily.precipitation_sum?.[0];
  const hasReading = Number.isFinite(highC) && Number.isFinite(lowC);
  return {
    date: daily.time?.[0] || date || '',
    label: longDate(daily.time?.[0] || date, lang),
    available: hasReading,
    code: code ?? null,
    text: code === null ? '' : conditionText(code, lang),
    icon: code === null ? 'na' : conditionIcon(code, true),
    highC: Number.isFinite(highC) ? highC : null,
    lowC: Number.isFinite(lowC) ? lowC : null,
    high: formatTemp(highC, units),
    low: formatTemp(lowC, units),
    precip: Number.isFinite(precipMm)
      ? formatPrecipitation(precipMm, units, lang)
      : '--',
  };
}

/** "12 mm" or "0.5 in", the same way the rest of the show writes it. */
export function formatPrecipitation(mm, units = 'metric', lang = 'id') {
  if (!Number.isFinite(mm)) return '--';
  if (units === 'imperial') {
    const inches = mm / 25.4;
    const unit = { en: 'in', es: 'pulg', pt: 'pol', ja: 'インチ' }[lang] || 'in';
    return `${inches < 0.1 ? inches.toFixed(2) : inches.toFixed(1)} ${unit}`;
  }
  return `${mm < 10 ? mm.toFixed(1) : Math.round(mm)} mm`;
}

/** "2 PM" in English, 24-hour elsewhere — how each market writes its hours. */
export function hourLabel(hour, lang = 'id') {
  if (lang !== 'en') return String(hour).padStart(2, '0');
  const suffix = hour < 12 ? 'AM' : 'PM';
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve} ${suffix}`;
}

export function buildViewModel(raw, opts = {}) {
  const lang = normalizeLang(opts.lang);
  const units = opts.units === 'imperial' ? 'imperial' : 'metric';
  const place = {
    name: opts.place?.name || raw?.place?.name || '—',
    region: opts.place?.region || raw?.place?.region || '',
    country: opts.place?.country || raw?.place?.country || '',
    countryCode: opts.place?.countryCode || raw?.place?.countryCode || '',
    lat: Number.isFinite(opts.place?.lat) ? opts.place.lat : raw?.latitude,
    lon: Number.isFinite(opts.place?.lon) ? opts.place.lon : raw?.longitude,
    timezone: raw?.timezone || opts.place?.timezone || 'UTC',
    offsetSeconds: Number.isFinite(raw?.utc_offset_seconds) ? raw.utc_offset_seconds : 0,
  };

  const index = hourIndex(raw);
  const current = raw?.current || {};
  const code = normalizeCode(current.weather_code)
    ?? normalizeCode(raw?.hourly?.weather_code?.[Math.max(index, 0)])
    ?? normalizeCode(raw?.daily?.weather_code?.[0])
    ?? 3;
  const isDay = current.is_day === undefined ? true : Boolean(current.is_day);

  const temp = Number.isFinite(current.temperature_2m)
    ? current.temperature_2m
    : hourlyAt(raw, 'temperature_2m', index) ?? 26;
  const feels = Number.isFinite(current.apparent_temperature)
    ? current.apparent_temperature
    : hourlyAt(raw, 'apparent_temperature', index) ?? temp;
  const humidity = Number.isFinite(current.relative_humidity_2m)
    ? current.relative_humidity_2m
    : hourlyAt(raw, 'relative_humidity_2m', index) ?? 70;
  const dew = hourlyAt(raw, 'dew_point_2m', index)
    ?? Math.max(-60, temp - (100 - humidity) / 5);
  const visibilityKm = (hourlyAt(raw, 'visibility', index) ?? 16000) / 1000;
  const windSpeed = Number.isFinite(current.wind_speed_10m)
    ? current.wind_speed_10m
    : hourlyAt(raw, 'wind_speed_10m', index) ?? 0;
  const windDeg = Number.isFinite(current.wind_direction_10m)
    ? current.wind_direction_10m
    : 0;
  const gusts = Number.isFinite(current.wind_gusts_10m)
    ? current.wind_gusts_10m
    : hourlyAt(raw, 'wind_gusts_10m', index);
  const pressure = Number.isFinite(current.pressure_msl)
    ? current.pressure_msl
    : hourlyAt(raw, 'pressure_msl', index) ?? NaN;
  const pressureInfo = formatPressure(pressure, units, lang);

  const currentModel = {
    code,
    text: conditionText(code, lang),
    icon: conditionIcon(code, isDay),
    isDay,
    tempC: temp,
    temp: formatTemp(temp, units, { withDegree: false }),
    feels: formatTemp(feels, units, { withDegree: false }),
    humidity: Math.round(humidity),
    dew: formatTemp(dew, units, { withDegree: false }),
    visibility: formatVisibility(visibilityKm, units),
    visibilityUnit: units === 'imperial' ? t(lang, 'unit.miles') : t(lang, 'unit.km'),
    windDeg,
    windSpeed: formatWind(windSpeed, units),
    windDir: windDirection(windDeg, lang),
    windUnit: windUnitLabel(units, lang),
    windText: `${windDirection(windDeg, lang)} ${formatWind(windSpeed, units)} ${windUnitLabel(units, lang)}`,
    gustsText: Number.isFinite(gusts)
      ? `${formatWind(gusts, units)} ${windUnitLabel(units, lang)}`
      : t(lang, 'cc.none'),
    pressure: pressureInfo,
    pressureTrend: pressureTrend(raw, index),
    precipitation: Number.isFinite(current.precipitation) ? current.precipitation : 0,
    cloudCover: Number.isFinite(current.cloud_cover) ? current.cloud_cover : undefined,
    kind: weatherKind(code),
    updatedAt: current.time || raw?.hourly?.time?.[index] || '',
  };

  const dailyDates = raw?.daily?.time || [];
  const dayCount = Math.min(7, dailyDates.length);
  const days = [];
  for (let i = 0; i < dayCount; i += 1) {
    const date = dailyDates[i];
    const dayCode = normalizeCode(raw?.daily?.weather_code?.[i]) ?? currentModel.code;
    const maxC = dailyAt(raw, 'temperature_2m_max', i) ?? temp;
    const minC = dailyAt(raw, 'temperature_2m_min', i) ?? feels;
    const pop = Math.round(dailyAt(raw, 'precipitation_probability_max', i) ?? 0);
    const dayWind = dailyAt(raw, 'wind_speed_10m_max', i) ?? windSpeed;
    const dayWindDir = windDirection(dailyAt(raw, 'wind_direction_10m_dominant', i) ?? windDeg, lang);
    const dateObj = parseDate(date);

    const model = {
      index: i,
      date,
      weekday: t(lang, `day.${dateObj ? dateObj.getDay() : 0}`),
      code: dayCode,
      text: conditionText(dayCode, lang),
      conditionLines: conditionLines(conditionShort(dayCode, lang)),
      icon: conditionIcon(dayCode, true),
      nightIcon: conditionIcon(dayCode, false),
      max: formatTemp(maxC, units, { withDegree: false }),
      min: formatTemp(minC, units, { withDegree: false }),
      maxText: formatTemp(maxC, units),
      minText: formatTemp(minC, units),
      pop,
      precipText: t(lang, 'precip.chance', { p: pop }),
      uv: dailyAt(raw, 'uv_index_max', i),
      sunrise: raw?.daily?.sunrise?.[i] || '',
      sunset: raw?.daily?.sunset?.[i] || '',
      windSpeed: formatWind(dayWind, units),
      windUnit: windUnitLabel(units, lang),
      windDir: dayWindDir,
    };
    model.narrativeDay = narrativeFor('day', model, lang, place.name);
    days.push(model);
  }

  // If the provider returned fewer than 7 days, pad with the last one so the
  // outlook always has exactly 7 boxes.
  while (days.length < 7) {
    const last = days[days.length - 1] || {
      weekday: '—', code: 3, text: conditionText(3, lang),
      conditionLines: conditionLines(conditionText(3, lang)),
      icon: 'cloudy', max: '--', min: '--', pop: 0,
      precipText: t(lang, 'precip.chance', { p: 0 }),
      narrativeDay: '',
    };
    days.push({
      ...last,
      index: days.length,
      narrativeDay: last.narrativeDay || '',
    });
  }

  const today = days[0];
  const tomorrow = days[1] || days[0];
  const tonightCode = eveningCode(raw, dailyDates[0] || '') ?? today.code;
  const tomorrowNightCode = eveningCode(raw, dailyDates[1] || '') ?? tomorrow.code;

  const todayModel = {
    ...today,
    code: today.code,
    icon: today.icon,
    narrative: narrativeFor('today', today, lang, place.name),
    temp: today.max,
    tempText: today.maxText,
  };

  const tonightModel = {
    ...today,
    code: tonightCode,
    text: conditionText(tonightCode, lang),
    icon: conditionIcon(tonightCode, false),
    conditionLines: conditionLines(conditionText(tonightCode, lang)),
    temp: today.min,
    tempText: today.minText,
    narrative: narrativeFor('tonight', { ...today, text: conditionText(tonightCode, lang) }, lang, place.name),
  };

  const tomorrowModel = {
    ...tomorrow,
    narrative: narrativeFor('tomorrow', tomorrow, lang, place.name),
    temp: tomorrow.max,
    tempText: tomorrow.maxText,
  };

  const tomorrowNightModel = {
    ...tomorrow,
    code: tomorrowNightCode,
    text: conditionText(tomorrowNightCode, lang),
    icon: conditionIcon(tomorrowNightCode, false),
    conditionLines: conditionLines(conditionText(tomorrowNightCode, lang)),
    temp: tomorrow.min,
    tempText: tomorrow.minText,
    narrative: narrativeFor('tomorrowNight', { ...tomorrow, text: conditionText(tomorrowNightCode, lang) }, lang, place.name),
  };

  return {
    lang,
    units,
    place,
    isDay,
    current: currentModel,
    days,
    today: todayModel,
    tonight: tonightModel,
    tomorrow: tomorrowModel,
    tomorrowNight: tomorrowNightModel,
    almanac: buildAlmanac(raw, { lang, units }),
    hourly: buildHourly(raw, { lang, units, count: 12 }),
    updated: new Date(),
    timezone: place.timezone,
    offsetSeconds: place.offsetSeconds,
  };
}

function parseDate(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/* ------------------------------------------------------------------ *
 * Clock helpers
 * ------------------------------------------------------------------ */

/** Local time at the forecast location, using the provider's UTC offset. */
export function localTimeParts(offsetSeconds, lang, date = new Date()) {
  const ms = date.getTime() + (Number(offsetSeconds) || 0) * 1000;
  const local = new Date(ms);
  const hours = local.getUTCHours();
  const minutes = local.getUTCMinutes();
  if (lang === 'en') {
    const suffix = hours >= 12 ? 'PM' : 'AM';
    const h12 = hours % 12 || 12;
    return { text: `${h12}:${String(minutes).padStart(2, '0')} ${suffix}`, hours, minutes };
  }
  return { text: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`, hours, minutes };
}
