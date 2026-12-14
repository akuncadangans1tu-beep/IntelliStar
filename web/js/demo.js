/**
 * demo.js — deterministic, plausible sample weather.
 *
 * Used when neither the browser nor the local server can reach Open-Meteo
 * (for example inside an offline sandbox preview). The generated payload has
 * the same shape as Open-Meteo's forecast response, so every page of the
 * emulator can be exercised without a network connection.
 */

/* ---------------------------- utilities ---------------------------- */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(parts) {
  let h = 2166136261;
  for (const ch of parts.join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = (v) => Math.round(v * 10) / 10;
const iso = (date) => date.toISOString().slice(0, 19);

function dayOfYear(date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.floor((date.getTime() - start) / 86400000) + 1;
}

function dewPoint(tempC, humidity) {
  const rh = clamp(humidity, 1, 100);
  const a = 17.27;
  const b = 237.7;
  const alpha = (a * tempC) / (b + tempC) + Math.log(rh / 100);
  return (b * alpha) / (a - alpha);
}

function feelsLike(tempC, humidity, windKmh) {
  // A compact heat-index / wind-chill blend, good enough for display.
  if (tempC >= 27) {
    const t = tempC;
    const r = humidity;
    return t + 0.33 * ((r / 100) * 6.105 * Math.exp((17.27 * t) / (237.7 + t))) - 4;
  }
  if (tempC <= 10 && windKmh > 4.8) {
    const v = Math.pow(windKmh, 0.16);
    return 13.12 + 0.6215 * tempC - 11.37 * v + 0.3965 * tempC * v;
  }
  return tempC;
}

/* ---------------------------- climate model ---------------------------- */

function climateFor(lat, lon, localNow, random) {
  const doy = dayOfYear(localNow);
  const absLat = Math.abs(lat);
  const season = Math.cos(((doy - 172) / 365.25) * Math.PI * 2) * (lat >= 0 ? 1 : -1);
  const tropical = absLat < 15;
  const base = tropical
    ? 27.5 + season * 1.2
    : 28 - absLat * 0.17 + season * (absLat / 90) * 20;
  const diurnal = tropical ? 4.5 : 5 + (absLat / 90) * 5;
  const humidityBase = tropical ? 82 : 68;
  const storminess = tropical
    ? (lon > 60 && lon < 160 ? 0.32 : 0.24)
    : 0.16;
  return {
    base,
    diurnal,
    humidityBase,
    storminess,
    sunrise: 6 - (absLat / 90) * 1.4 - season * (absLat / 90) * 0.6,
    sunset: 18 + (absLat / 90) * 1.4 + season * (absLat / 90) * 0.6,
    random,
  };
}

function dayRegime(climate, random) {
  const r = random();
  if (r < climate.storminess) return 'storm';
  if (r < climate.storminess + 0.4) return 'shower';
  if (r < 0.2) return 'overcast';
  return 'fair';
}

function codeForHour(regime, climate, hour, humidity, random) {
  const r = random();
  if (regime === 'storm') {
    if (hour >= 14 && hour <= 20 && r < 0.55) return r < 0.15 ? 99 : 95;
    return r < 0.55 ? 63 : 3;
  }
  if (regime === 'shower') {
    if (hour >= 12 && hour <= 20 && r < 0.4) return r < 0.5 ? 80 : 61;
    return r < 0.55 ? 2 : 3;
  }
  if (regime === 'overcast') {
    return r < 0.7 ? 3 : 2;
  }
  // fair
  if (hour < 6 && humidity > 92 && climate.base < 24) return 45;
  if (r < 0.55) return 0;
  if (r < 0.85) return 1;
  return 2;
}

function visibilityFor(code) {
  if (code === 0 || code === 1) return 20000;
  if (code === 2) return 16000;
  if (code === 3) return 12000;
  if (code === 45 || code === 48) return 600;
  if (code === 95 || code === 96 || code === 99) return 4000;
  if (code === 61 || code === 63 || code === 80) return 8000;
  if (code === 65 || code === 82) return 4500;
  return 9000;
}

/* ---------------------------- generator ---------------------------- */

/**
 * @param {{name?:string, region?:string, country?:string, countryCode?:string,
 *          lat:number, lon:number}} place
 * @param {{now?:Date, seed?:string}} options
 */
export function generateDemoForecast(place, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const lat = Number.isFinite(place?.lat) ? place.lat : -2.9909;
  const lon = Number.isFinite(place?.lon) ? place.lon : 104.7565;
  const offsetHours = clamp(Math.round(lon / 15), -12, 14);
  const offsetSeconds = offsetHours * 3600;

  const localNow = new Date(now.getTime() + offsetSeconds * 1000);
  const random = mulberry32(
    hashSeed([options.seed || place?.name || 'demo', lat.toFixed(2), lon.toFixed(2), localNow.toISOString().slice(0, 10)]),
  );
  const climate = climateFor(lat, lon, localNow, random);

  // Local midnight of "today", in fake-local UTC space.
  const start = new Date(Date.UTC(
    localNow.getUTCFullYear(),
    localNow.getUTCMonth(),
    localNow.getUTCDate(),
    0, 0, 0,
  ));

  const hourly = {
    time: [],
    temperature_2m: [],
    relative_humidity_2m: [],
    dew_point_2m: [],
    apparent_temperature: [],
    precipitation_probability: [],
    precipitation: [],
    weather_code: [],
    visibility: [],
    wind_speed_10m: [],
    wind_direction_10m: [],
    wind_gusts_10m: [],
    pressure_msl: [],
    cloud_cover: [],
    is_day: [],
  };

  const days = [];
  const totalHours = 24 * 8;
  let currentPressure = 1011 + (random() - 0.5) * 8;
  const windBase = 6 + random() * 10;
  const windDirBase = random() * 360;
  let regime = 'fair';
  let regimeDay = -1;

  for (let h = 0; h < totalHours; h += 1) {
    const time = new Date(start.getTime() + h * 3600 * 1000);
    const dayIndex = Math.floor(h / 24);
    const hour = time.getUTCHours();

    if (dayIndex !== regimeDay) {
      regimeDay = dayIndex;
      regime = dayRegime(climate, random);
      days.push({
        date: iso(time).slice(0, 10),
        regime,
        pop: regime === 'storm' ? 85 : regime === 'shower' ? 65 : regime === 'overcast' ? 35 : 15,
        uv: regime === 'fair' ? 7 + random() * 4 : regime === 'shower' ? 3 + random() * 3 : 2 + random() * 2,
        code: regime === 'storm' ? 95 : regime === 'shower' ? 80 : regime === 'overcast' ? 3 : 1,
        windMax: windBase + random() * 10,
      });
    }

    // A gentle day-to-day temperature drift.
    const drift = Math.sin((dayIndex / 3) * Math.PI) * 1.2;
    const diurnalShape = Math.sin(((hour - 9) / 24) * Math.PI * 2);
    let temp = climate.base + drift + climate.diurnal * diurnalShape + (random() - 0.5) * 0.8;

    const humidity = clamp(
      climate.humidityBase - diurnalShape * 10 + (regime === 'storm' ? 10 : regime === 'shower' ? 4 : 0) + (random() - 0.5) * 6,
      32,
      98,
    );

    const code = codeForHour(regime, climate, hour, humidity, random);
    if (code >= 61) temp -= 1.5 + random() * 1.2;
    if (code === 45) temp -= 1.2;

    currentPressure += (random() - 0.5) * 0.6;
    currentPressure = clamp(currentPressure, 995, 1026);

    const windSpeed = clamp(
      windBase + (regime === 'storm' ? 12 : 0) + Math.sin((hour / 24) * Math.PI) * 4 + (random() - 0.5) * 3,
      2,
      55,
    );
    const windDir = (windDirBase + Math.sin(dayIndex) * 35 + (random() - 0.5) * 20 + 360) % 360;
    const isDay = hour >= Math.round(climate.sunrise) && hour < Math.round(climate.sunset);
    const precip = code >= 51 ? (code === 95 || code === 96 || code === 99 ? 4 : 0.6 + random() * 2.4) : 0;

    hourly.time.push(iso(time));
    hourly.temperature_2m.push(round1(temp));
    hourly.relative_humidity_2m.push(Math.round(humidity));
    hourly.dew_point_2m.push(round1(dewPoint(temp, humidity)));
    hourly.apparent_temperature.push(round1(feelsLike(temp, humidity, windSpeed)));
    hourly.precipitation_probability.push(code >= 51 ? Math.round(55 + random() * 40) : Math.round(regime === 'fair' ? 5 + random() * 15 : 25 + random() * 30));
    hourly.precipitation.push(round1(precip));
    hourly.weather_code.push(code);
    hourly.visibility.push(visibilityFor(code));
    hourly.wind_speed_10m.push(round1(windSpeed));
    hourly.wind_direction_10m.push(Math.round(windDir));
    hourly.wind_gusts_10m.push(round1(windSpeed * (1.4 + random() * 0.4)));
    hourly.pressure_msl.push(round1(currentPressure));
    hourly.cloud_cover.push(code === 0 ? 5 : code === 1 ? 25 : code === 2 ? 55 : code === 3 ? 90 : 95);
    hourly.is_day.push(isDay);
  }

  const currentIndex = clamp(
    Math.floor((localNow.getTime() - start.getTime()) / 3600000),
    0,
    totalHours - 1,
  );
  const currentTime = iso(new Date(start.getTime() + currentIndex * 3600000));

  const daily = {
    time: [],
    weather_code: [],
    temperature_2m_max: [],
    temperature_2m_min: [],
    apparent_temperature_max: [],
    apparent_temperature_min: [],
    precipitation_probability_max: [],
    precipitation_sum: [],
    uv_index_max: [],
    daylight_duration: [],
    sunrise: [],
    sunset: [],
    wind_speed_10m_max: [],
    wind_direction_10m_dominant: [],
  };

  for (let d = 0; d < 8; d += 1) {
    const dayStart = d * 24;
    const temps = hourly.temperature_2m.slice(dayStart, dayStart + 24);
    const pops = hourly.precipitation_probability.slice(dayStart, dayStart + 24);
    const precipSum = hourly.precipitation.slice(dayStart, dayStart + 24).reduce((a, b) => a + b, 0);
    const windMax = Math.max(...hourly.wind_speed_10m.slice(dayStart, dayStart + 24));
    const date = days[d]?.date || iso(new Date(start.getTime() + d * 86400000)).slice(0, 10);
    const sunrise = new Date(`${date}T00:00:00Z`);
    const sunset = new Date(`${date}T00:00:00Z`);
    sunrise.setUTCMinutes(Math.round(climate.sunrise * 60));
    sunset.setUTCMinutes(Math.round(climate.sunset * 60));

    daily.time.push(date);
    daily.weather_code.push(days[d]?.code ?? 2);
    daily.temperature_2m_max.push(Math.max(...temps));
    daily.temperature_2m_min.push(Math.min(...temps));
    daily.apparent_temperature_max.push(Math.max(...hourly.apparent_temperature.slice(dayStart, dayStart + 24)));
    daily.apparent_temperature_min.push(Math.min(...hourly.apparent_temperature.slice(dayStart, dayStart + 24)));
    daily.precipitation_probability_max.push(days[d]?.pop ?? Math.max(...pops));
    daily.precipitation_sum.push(round1(precipSum));
    daily.uv_index_max.push(round1(days[d]?.uv ?? 5));
    daily.daylight_duration.push(Math.round((climate.sunset - climate.sunrise) * 3600));
    daily.sunrise.push(iso(sunrise));
    daily.sunset.push(iso(sunset));
    daily.wind_speed_10m_max.push(round1(windMax));
    daily.wind_direction_10m_dominant.push(hourly.wind_direction_10m[dayStart + 12] ?? 180);
  }

  return {
    latitude: lat,
    longitude: lon,
    timezone: `Demo/UTC${offsetHours >= 0 ? '+' : ''}${offsetHours}`,
    utc_offset_seconds: offsetSeconds,
    current: {
      time: currentTime,
      interval: 900,
      temperature_2m: hourly.temperature_2m[currentIndex],
      relative_humidity_2m: hourly.relative_humidity_2m[currentIndex],
      apparent_temperature: hourly.apparent_temperature[currentIndex],
      is_day: hourly.is_day[currentIndex] ? 1 : 0,
      precipitation: hourly.precipitation[currentIndex],
      weather_code: hourly.weather_code[currentIndex],
      cloud_cover: hourly.cloud_cover[currentIndex],
      pressure_msl: hourly.pressure_msl[currentIndex],
      wind_speed_10m: hourly.wind_speed_10m[currentIndex],
      wind_direction_10m: hourly.wind_direction_10m[currentIndex],
      wind_gusts_10m: hourly.wind_gusts_10m[currentIndex],
    },
    hourly,
    daily,
    demo: true,
    place: {
      name: place?.name || 'Demo',
      region: place?.region || '',
      country: place?.country || '',
      countryCode: place?.countryCode || '',
      lat,
      lon,
      timezone: `Demo/UTC${offsetHours >= 0 ? '+' : ''}${offsetHours}`,
    },
  };
}

/* ---------------------------- sample alert ---------------------------- */

/**
 * The sample bulletin in every language the interface offers.
 *
 * The preview switch used to carry Indonesian text into a Japanese or Spanish
 * broadcast: the page chrome was translated but the warning itself was not,
 * which reads as a half-finished page. The event name stays canonical English
 * because the SAME code and the icon are looked up by it; `eventLabel` is what
 * the page prints.
 */
const SAMPLE_TEXT = {
  id: {
    eventLabel: 'Peringatan Badai Guntur Hebat',
    headline: 'CONTOH — ini bukan peringatan nyata. Tampilan ini hanya untuk melihat halaman peringatan dan bar EAS.',
    description: 'Teks contoh: badai bergerak melintasi wilayah, dengan hujan lebat dan angin kencang. Tidak ada peringatan seperti ini untuk tempat ini.',
    instruction: 'Di sini peringatan sungguhan akan meminta Anda berlindung di dalam ruangan dan menjauhi jalan.',
    sender: 'Umpan contoh IntelliStar',
    source: 'CONTOH',
    area: 'Wilayah contoh',
  },
  en: {
    eventLabel: 'Severe Thunderstorm Warning',
    headline: 'SAMPLE — this is not a real warning. It exists so the alert pages and the EAS bar can be seen.',
    description: 'Sample text: storms moving through the area, with heavy rain and gusts. No such warning has been issued for this place.',
    instruction: 'This is where a real warning would tell you to take shelter indoors and stay off the roads.',
    sender: 'IntelliStar sample feed',
    source: 'SAMPLE',
    area: 'Sample area',
  },
  es: {
    eventLabel: 'Aviso de tormenta severa',
    headline: 'MUESTRA — este no es un aviso real. Existe para poder ver las páginas de aviso y la barra EAS.',
    description: 'Texto de muestra: tormentas avanzando por la zona, con lluvia intensa y rachas. No se ha emitido ningún aviso así para este lugar.',
    instruction: 'Aquí es donde un aviso real le pediría que se refugie bajo techo y no salga a la carretera.',
    sender: 'Fuente de muestra de IntelliStar',
    source: 'MUESTRA',
    area: 'Área de muestra',
  },
  pt: {
    eventLabel: 'Aviso de tempestade severa',
    headline: 'AMOSTRA — este não é um alerta real. Ele existe para mostrar as páginas de alerta e a barra EAS.',
    description: 'Texto de amostra: tempestades avançando pela região, com chuva forte e rajadas. Nenhum alerta assim foi emitido para este local.',
    instruction: 'É aqui que um alerta real pediria para você se abrigar e não sair às ruas.',
    sender: 'Fonte de amostra do IntelliStar',
    source: 'AMOSTRA',
    area: 'Área de amostra',
  },
  ja: {
    eventLabel: '激しい雷雨警報',
    headline: 'サンプル — これは実際の警報ではありません。警報ページとEASバーを確認するための表示です。',
    description: 'サンプル本文: 激しい雨と突風を伴う嵐が地域を通過しています。この場所に実際の警報は発表されていません。',
    instruction: '実際の警報では、屋内に避難し道路に出ないよう求められます。',
    sender: 'IntelliStar サンプル配信',
    source: 'サンプル',
    area: 'サンプル地域',
  },
};

/** The script for one language, falling back to Indonesian like the UI does. */
export function sampleAlertText(lang) {
  return SAMPLE_TEXT[lang] || SAMPLE_TEXT.id;
}

/**
 * One CAP-shaped alert for the "alert mode" preview switch.
 *
 * The alert pages, the EAS bar and the on-screen banner are otherwise only
 * reachable when the location really is under a warning — that made them
 * impossible to look at on a quiet day. The text says sample in every place a
 * reader could mistake it for a live warning: the headline, the description,
 * the sender and the source. The event name itself stays canonical because the
 * EAS bar and the alert pages look their code and icon up by that name.
 *
 * @param {{name?:string, region?:string, country?:string}} place
 * @param {{lang?:string, now?:Date}} options
 */
export function sampleAlert(place = {}, options = {}) {
  const text = sampleAlertText(options.lang);
  const now = options.now instanceof Date ? options.now : new Date();
  const ends = new Date(now.getTime() + 45 * 60 * 1000);
  const area = [place.name, place.region].filter(Boolean).join(', ') || text.area;
  return {
    id: 'sample-alert',
    event: 'Severe Thunderstorm Warning',
    eventLabel: text.eventLabel,
    headline: text.headline,
    description: text.description,
    instruction: text.instruction,
    severity: 'Severe',
    certainty: 'Likely',
    urgency: 'Expected',
    area,
    onset: now.toISOString(),
    ends: ends.toISOString(),
    expires: ends.toISOString(),
    sender: text.sender,
    source: text.source,
    // An explicit SAME callsign keeps the generated header from reading like a
    // real NWS office; the bar then prints SAMPLE01 instead of "UMPA/NWS".
    callsign: 'SAMPLE01',
    url: '',
    easCode: 'SVR',
    distanceKm: 0,
    sameCodes: [],
    sample: true,
  };
}
