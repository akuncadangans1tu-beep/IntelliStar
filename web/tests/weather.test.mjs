import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
  aqiCategory,
  buildAirQuality,
  buildRegionalModel,
  buildAlmanac,
  buildViewModel,
  conditionIcon,
  conditionLines,
  conditionText,
  conditionSeverity,
  cToF,
  eveningCode,
  formatDaylight,
  formatPressure,
  formatTemp,
  hpaToInHg,
  hourIndex,
  kmToMiles,
  kmhToMph,
  localTimeParts,
  uvBand,
  weatherKind,
  windDirection,
} from '../js/weather.js';
import { generateDemoForecast } from '../js/demo.js';
import {
  buildGeoNamesUrl,
  buildForecastUrl,
  fetchAirQuality,
  fetchAlerts,
  fetchMultiPointCurrent,
  fetchNearbyCities,
  geonamesFeatureCode,
  normalizeGeoNamesPlace,
  searchPlaces,
} from '../js/api.js';
import { applyScene } from '../js/scene.js';
import { t } from '../js/i18n.js';
import { QUICK_PLACES, haversineKm, nearbyPlaces, searchLocalPlaces } from '../js/places.js';
import { buildSegments, fitDuration, flavorDuration, SEGMENT_MAX_MS, SEGMENT_MIN_MS, SEGMENTS } from '../js/flavors.js';
import { buildHourly, hourLabel } from '../js/weather.js';
import { RADAR_NATIVE_MAX_ZOOM } from '../js/radar.js';
import { applyLiteClass, prefersLiteMode, radarQuality } from '../js/perf.js';
import {
  EAS_TTS,
  TTS_VOICES,
  chunkText,
  easAudioUrl,
  easFormBody,
  cloudAudioUrl,
  chunkLimitFor,
  fromServerVoice,
  loadVoices,
  setVoices,
  ttsVoiceList,
  CLOUD_CHUNK_LIMIT,
  resetEasProxyProbe,
  easText,
  extractEasDownloadLink,
  extractEasError,
  ttsProxyUrl,
  estimateSpeechMs,
  narrationFor,
  Speech,
  voiceById,
  resetVoices,
} from '../js/tts.js';

const fixture = JSON.parse(
  await readFile(new URL('./fixtures/palembang-openmeteo.json', import.meta.url), 'utf8'),
);

const place = {
  name: 'Palembang',
  region: 'Sumatera Selatan',
  country: 'Indonesia',
  countryCode: 'ID',
  lat: -2.9909,
  lon: 104.7565,
};

function build(units = 'metric', lang = 'id') {
  return buildViewModel(fixture, { lang, units, place });
}

test('condition codes map to the right icons and text', () => {
  assert.equal(conditionIcon(0, true), 'sunny');
  assert.equal(conditionIcon(0, false), 'nt_clear');
  assert.equal(conditionIcon(2, true), 'partlycloudy');
  assert.equal(conditionIcon(2, false), 'nt_partlycloudy');
  assert.equal(conditionIcon(95, true), 'tstorms');
  assert.equal(conditionIcon(95, false), 'nt_tstorms');
  assert.equal(conditionIcon(86, true), 'snow');
  assert.equal(conditionIcon(999, true), 'unknown');
  assert.equal(conditionText(0, 'id'), 'Cerah');
  assert.equal(conditionText(95, 'id'), 'Hujan Petir');
  assert.equal(conditionText(95, 'en'), 'Thunderstorms');
  assert.equal(conditionText(999, 'id'), 'Tidak Tersedia');
  assert.ok(conditionSeverity(95) > conditionSeverity(3));
});

test('condition text is split into two outlook lines', () => {
  assert.equal(conditionLines('Hujan Petir'), 'Hujan<br>Petir');
  assert.equal(conditionLines('Cerah'), 'Cerah');
  assert.equal(conditionLines('Berawan Sebagian'), 'Berawan<br>Sebagian');
});

test('unit conversions are correct', () => {
  assert.equal(Math.round(cToF(30)), 86);
  assert.equal(cToF(0), 32);
  assert.equal(Math.round(kmhToMph(100)), 62);
  assert.equal(Math.round(kmToMiles(10)), 6);
  assert.equal(hpaToInHg(1013.25).toFixed(2), '29.92');
  assert.equal(formatTemp(30.4, 'metric'), '30°');
  assert.equal(formatTemp(30.4, 'imperial'), '87°');
  assert.equal(formatPressure(1009.2, 'metric', 'id').value, '1009');
  assert.equal(formatPressure(1009.2, 'metric', 'id').unit, 'hPa');
  assert.equal(formatPressure(1013.25, 'imperial', 'en').value, '29.92');
  assert.equal(windDirection(70, 'id'), 'T');
  assert.equal(windDirection(50, 'id'), 'TL');
  assert.equal(windDirection(50, 'en'), 'NE');
});

test('hourIndex picks the current observation hour', () => {
  assert.equal(fixture.hourly.time[hourIndex(fixture)], '2026-12-11T14:00');
});

test('eveningCode picks the worst evening condition', () => {
  assert.equal(eveningCode(fixture, '2026-12-11'), 95);
  assert.equal(eveningCode(fixture, '2026-12-12'), 95);
  assert.equal(weatherKind(95), 'storm');
  assert.equal(weatherKind(45), 'fog');
  assert.equal(weatherKind(71), 'snow');
});

test('buildViewModel produces a complete Indonesian metric model', () => {
  const vm = build();

  assert.equal(vm.place.name, 'Palembang');
  assert.equal(vm.current.temp, '30');
  assert.equal(vm.current.tempC, 30.4);
  assert.equal(vm.current.text, 'Berawan Sebagian');
  assert.equal(vm.current.icon, 'partlycloudy');
  assert.equal(vm.current.humidity, 78);
  assert.equal(vm.current.visibility, '12');
  assert.equal(vm.current.visibilityUnit, 'km');
  assert.equal(vm.current.windText, 'T 11 km/jam');
  assert.equal(vm.current.feels, '35');
  assert.equal(vm.current.dew, '25');
  assert.equal(vm.current.pressure.value, '1009');
  assert.equal(vm.current.pressure.unit, 'hPa');
  assert.ok(vm.current.gustsText.endsWith('km/jam'));

  assert.equal(vm.days.length, 7);
  assert.equal(vm.days[0].date, '2026-12-11');
  assert.equal(vm.days[0].max, '31');
  assert.equal(vm.days[0].min, '24');
  assert.equal(vm.days[0].pop, 70);
  assert.equal(vm.days[0].precipText, '70% peluang hujan');
  assert.equal(vm.days[1].icon, 'tstorms');
  assert.equal(vm.days[1].conditionLines, 'Hujan<br>Petir');

  assert.equal(vm.today.temp, '31');
  assert.match(vm.today.narrative, /^Hari ini di Palembang, cuaca diperkirakan hujan lokal ringan\./);
  assert.match(vm.today.narrative, /peluang hujan 70 persen/);

  assert.equal(vm.tonight.temp, '24');
  assert.equal(vm.tonight.icon, 'nt_tstorms');
  assert.match(vm.tonight.narrative, /^Malam ini cuaca diperkirakan hujan petir\./);

  assert.equal(vm.tomorrow.icon, 'tstorms');
  assert.equal(vm.tomorrowNight.icon, 'nt_tstorms');
  assert.match(vm.tomorrowNight.narrative, /^Besok malam/);
});

test('buildViewModel switches to imperial and English', () => {
  const vm = build('imperial', 'en');
  assert.equal(vm.current.temp, '87');
  assert.equal(vm.current.text, 'Partly Cloudy');
  assert.equal(vm.current.visibilityUnit, 'miles');
  assert.equal(vm.current.pressure.value, '29.80');
  assert.equal(vm.current.pressure.unit, 'inHg');
  assert.equal(vm.current.windUnit, 'mph');
  assert.equal(vm.days[0].max, '88');
  assert.match(vm.today.narrative, /^Today in Palembang, expect light rain showers\./);
  assert.equal(vm.days[0].precipText, '70% chance of rain');
});

test('weekday labels follow the forecast date', () => {
  const vm = build();
  const idDays = ['MIN', 'SEN', 'SEL', 'RAB', 'KAM', 'JUM', 'SAB'];
  assert.equal(vm.days[0].weekday, idDays[new Date('2026-12-11T12:00:00').getDay()]);
  assert.equal(vm.days[6].weekday, idDays[new Date('2026-12-17T12:00:00').getDay()]);
});

test('local clock uses the forecast location offset', () => {
  const at = new Date('2026-12-11T00:00:00Z');
  assert.equal(localTimeParts(25200, 'id', at).text, '07:00');
  assert.equal(localTimeParts(25200, 'en', at).text, '7:00 AM');
  assert.equal(localTimeParts(-18000, 'id', at).text, '19:00');
});

test('demo data is deterministic and shaped like Open-Meteo', () => {
  const now = new Date('2026-12-11T07:00:00Z');
  const a = generateDemoForecast(place, { now });
  const b = generateDemoForecast(place, { now });
  assert.deepEqual(a.current, b.current);
  assert.equal(a.demo, true);
  assert.equal(a.daily.time.length, 8);
  assert.equal(a.hourly.time.length, 192);
  assert.equal(a.current.is_day, 1);

  const vm = buildViewModel(a, { place, lang: 'id', units: 'metric' });
  assert.equal(vm.days.length, 7);
  assert.notEqual(vm.current.temp, '--');
  assert.ok(vm.current.pressure.value !== '--');
  assert.ok(vm.today.narrative.length > 20);

  const elsewhere = generateDemoForecast(
    { name: 'Reykjavik', lat: 64.15, lon: -21.94 },
    { now },
  );
  assert.notDeepEqual(a.daily.temperature_2m_max, elsewhere.daily.temperature_2m_max);
});

test('demo data reacts to the date', () => {
  const winter = generateDemoForecast(
    { name: 'Berlin', lat: 52.52, lon: 13.4 },
    { now: new Date('2026-01-15T12:00:00Z') },
  );
  const summer = generateDemoForecast(
    { name: 'Berlin', lat: 52.52, lon: 13.4 },
    { now: new Date('2026-07-15T12:00:00Z') },
  );
  const winterMean = winter.daily.temperature_2m_max.reduce((a, b) => a + b, 0) / 8;
  const summerMean = summer.daily.temperature_2m_max.reduce((a, b) => a + b, 0) / 8;
  assert.ok(summerMean > winterMean, `${summerMean} should exceed ${winterMean}`);
});

test('forecast URL requests every field the UI needs', () => {
  const url = new URL(buildForecastUrl(-2.99, 104.75));
  assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast');
  for (const field of ['temperature_2m', 'dew_point_2m', 'visibility', 'pressure_msl']) {
    assert.ok(url.searchParams.get('hourly').includes(field), field);
  }
  assert.ok(url.searchParams.get('daily').includes('precipitation_probability_max'));
  assert.equal(url.searchParams.get('forecast_days'), '8');
  assert.equal(url.searchParams.get('timezone'), 'auto');
});

test('scene classes follow the weather and time of day', () => {
  const classes = new Set();
  const el = {
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
    },
    dataset: {},
  };

  applyScene(el, {
    current: { kind: 'clear' },
    isDay: true,
  });
  assert.ok(classes.has('scene-clear-day'));

  applyScene(el, {
    current: { kind: 'rain' },
    isDay: false,
  });
  assert.ok(classes.has('scene-night'));
  assert.ok(classes.has('scene-rain-on'));
  assert.ok(!classes.has('scene-clear-day'));

  applyScene(el, {
    current: { kind: 'storm' },
    isDay: true,
  });
  assert.ok(classes.has('scene-storm'));
  assert.ok(!classes.has('scene-night'));
});

test('translations interpolate and fall back safely', () => {
  assert.equal(t('id', 'wx.0'), 'Cerah');
  assert.equal(t('en', 'wx.95'), 'Thunderstorms');
  assert.equal(t('id', 'precip.chance', { p: 40 }), '40% peluang hujan');
  assert.equal(t('id', 'unit.metricToggle'), '°C · km/jam');
  assert.equal(t('en', 'unit.metricToggle'), '°C · km/h');
  assert.equal(t('id', 'radar.frame', { time: '14:20' }), 'Radar · 14:20');
  assert.equal(t('id', 'missing.key'), 'missing.key');
});


test('offline place list powers quick picks and search', () => {
  assert.equal(QUICK_PLACES.length, 8);
  assert.equal(QUICK_PLACES[0].name, 'Palembang');
  assert.equal(QUICK_PLACES[0].lat, -2.9909);

  const results = searchLocalPlaces('band');
  assert.equal(results[0].name, 'Bandung');
  assert.ok(results.some((place) => place.name === 'Bandar Lampung'));

  assert.equal(searchLocalPlaces('palembang')[0].name, 'Palembang');
  assert.equal(searchLocalPlaces('jawa')[0].country, 'Indonesia');
  assert.equal(searchLocalPlaces('a').length, 0);
  assert.equal(searchLocalPlaces('zzzzzz').length, 0);
});


test('geocoding degrades gracefully to the offline list', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  try {
    const results = await searchPlaces('Bandung', 'id');
    assert.equal(results[0].name, 'Bandung');

    const byCountry = await searchPlaces('Tokyo', 'en');
    assert.equal(byCountry[0].name, 'Tokyo');

    const coords = await searchPlaces('-6.2, 106.8', 'id');
    assert.equal(coords[0].lat, -6.2);
    assert.equal(coords[0].lon, 106.8);
    assert.match(coords[0].name, /-6\.200, 106\.800/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('flavors follow renderE-style presentation products', () => {
  const day = buildSegments('auto', { isDay: true, alerts: 0 });
  assert.deepEqual(day.map((s) => s.id), [
    'current', 'radar', 'regional', 'today', 'tonight', 'tomorrow', 'hourly', 'lastYear', 'almanac', 'airQuality', 'outlook',
  ]);
  assert.equal(day[0].product, 'Local_CurrentConditions');
  assert.equal(day[day.length - 1].product, 'Local_7Day');
  assert.ok(flavorDuration(day) > 50000);

  const night = buildSegments('auto', { isDay: false, alerts: 0 });
  assert.deepEqual(night.map((s) => s.id), [
    'current', 'radar', 'regional', 'tonight', 'tomorrow', 'tomorrowNight', 'hourly', 'lastYear', 'almanac', 'airQuality', 'outlook',
  ]);

  const compact = buildSegments('compact', {});
  // The short flavour keeps the map: only the regional map, almanac and air
  // page are dropped, and the setup screen lists exactly that.
  assert.deepEqual(compact.map((s) => s.id), ['current', 'radar', 'today', 'hourly', 'lastYear', 'outlook']);
  assert.ok(compact.some((s) => s.id === 'radar'), 'the map never disappears');

  // A warning is not optional content: the short flavour used to drop the alert
  // page, so the alert preview aired on "Otomatis" and silently vanished on
  // "Ringkas" — exactly the "it does not appear" report.
  const compactAlert = buildSegments('compact', { alerts: 1 });
  assert.deepEqual(compactAlert.map((s) => s.id), ['singleAlert', 'current', 'radar', 'today', 'hourly', 'lastYear', 'outlook']);
  const compactMany = buildSegments('compact', { alerts: 2 });
  assert.equal(compactMany[0].id, 'multipleAlerts');
  assert.ok(flavorDuration(compact) < flavorDuration(day));

  const storm = buildSegments('storm', {});
  assert.ok(storm.some((s) => s.id === 'zoomedRadar'));
  assert.ok(storm.some((s) => s.id === 'radar'));

  const single = buildSegments('full', { alerts: 1 });
  assert.equal(single[0].id, 'singleAlert');
  assert.equal(single[1].id, 'current');

  const multiple = buildSegments('full', { alerts: 3 });
  assert.equal(multiple[0].id, 'multipleAlerts');

  for (const segment of Object.values(SEGMENTS)) {
    assert.ok(segment.page.endsWith('-page'));
    assert.ok(segment.label.startsWith('timeline.'));
    assert.ok(segment.dur >= 7000);
    assert.ok(segment.logo.endsWith('.svg'));
  }
});

test('static hosting never calls the /api proxy', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('network disabled');
  };
  try {
    // Node has no `location`, which mirrors a static GitHub Pages build:
    // alerts are proxy-only, so they must resolve to [] without a request.
    assert.deepEqual(await fetchAlerts(-2.99, 104.75), []);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test('setup screen offers global search, not preset cities', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="place-input"'));
  assert.ok(html.includes('data-i18n="setup.searchHint"'));
  assert.equal(/quick-places|class="chips"/.test(html), false);
});

test('radar tiles stay inside RainViewer\'s free zoom range', () => {
  // RainViewer serves placeholder tiles ("Zoom Level Not Supported") above 7.
  assert.equal(RADAR_NATIVE_MAX_ZOOM, 7);
});

test('lite mode is chosen for small or motion-averse devices', () => {
  const base = { navigator: {}, matchMedia: () => ({ matches: false }) };
  assert.equal(prefersLiteMode(base), false);
  assert.equal(prefersLiteMode({ ...base, navigator: { hardwareConcurrency: 2 } }), true);
  assert.equal(prefersLiteMode({ ...base, navigator: { deviceMemory: 2 } }), true);
  assert.equal(prefersLiteMode({ ...base, navigator: { connection: { saveData: true } } }), true);
  assert.equal(
    prefersLiteMode({ navigator: { hardwareConcurrency: 16 }, matchMedia: () => ({ matches: true }) }),
    true,
  );
  // Desktop-class hardware stays in full quality.
  assert.equal(prefersLiteMode({ navigator: { hardwareConcurrency: 8, deviceMemory: 8 }, matchMedia: () => ({ matches: false }) }), false);
});

test('lite mode reduces the radar animation budget', () => {
  const full = radarQuality(false);
  const lite = radarQuality(true);
  assert.ok(lite.frames < full.frames);
  assert.ok(lite.intervalMs > full.intervalMs);
});

test('applyLiteClass toggles the lite hook on <html>', () => {
  const classes = new Set();
  const doc = { documentElement: { classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } } };
  applyLiteClass(doc, true);
  assert.ok(classes.has('lite'));
  applyLiteClass(doc, false);
  assert.equal(classes.has('lite'), false);
});

/* ------------------------------------------------------------------ *
 * Voice narration
 * ------------------------------------------------------------------ */

test('narration offers Indonesian, US English and British English', () => {
  const ids = TTS_VOICES.map((voice) => voice.id);
  assert.deepEqual(ids, ['off', 'id', 'en-US', 'en-GB']);
  assert.equal(voiceById('en-GB').tl, 'en-GB');
  assert.equal(voiceById('nope').id, 'off');
  assert.equal(voiceById('off').lang, null);
  assert.equal(voiceById('id').lang, 'id');
  assert.equal(voiceById('en-US').lang, 'en');
});

test('narration is chunked below the endpoint limit and keeps every word', () => {
  const text = 'Hari ini cerah dengan suhu tiga puluh derajat. '
    + 'Malam ini diperkirakan hujan ringan di beberapa wilayah, terutama setelah pukul delapan malam, '
    + 'dan angin bertiup dari arah tenggara dengan kecepatan sedang. Besok pagi langit berawan.';
  const chunks = chunkText(text, 120);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) assert.ok(chunk.length <= 120, `too long: ${chunk.length}`);
  const joined = chunks.join(' ').replace(/\s+/g, ' ').trim();
  assert.equal(joined, text.replace(/\s+/g, ' ').trim());
  assert.deepEqual(chunkText('   '), []);
});

test('a single long unpunctuated sentence still splits on words', () => {
  const words = Array.from({ length: 90 }, (_, i) => `kata${i}`).join(' ');
  const chunks = chunkText(words, 100);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) assert.ok(chunk.length <= 100);
  assert.equal(chunks.join(' '), words);
});

test('narration picks the right script per broadcast page', () => {
  const vm = {
    place: { name: 'Palembang' },
    current: { text: 'Berawan', temp: '30', feels: '33', humidity: 78, windText: 'Tenggara 8 km/jam' },
    today: { narrative: 'Hari ini berawan.' },
    tonight: { narrative: 'Malam ini cerah.' },
    tomorrow: { narrative: 'Besok hujan.' },
    tomorrowNight: { narrative: 'Besok malam berawan.' },
  };
  assert.match(narrationFor('current-page', vm, 'id'), /Berawan/);
  assert.match(narrationFor('current-page', vm, 'id'), /78 persen/);
  assert.equal(narrationFor('today-page', vm, 'id'), 'Hari ini berawan.');
  assert.equal(narrationFor('tomorrow-night-page', vm, 'id'), 'Besok malam berawan.');
  assert.match(narrationFor('7day-page', vm, 'id'), /Palembang/);
  assert.match(narrationFor('radar-page', vm, 'id'), /Radar/);
  assert.match(
    narrationFor('single-alert-page', vm, 'en', { alerts: [{ event: 'Flood Warning', headline: 'River rising' }] }),
    /Flood Warning/,
  );
  assert.equal(narrationFor('unknown-page', vm, 'id'), '');
});

test('speech stays silent when the voice is off', async () => {
  const speech = new Speech();
  speech.setVoice('off');
  assert.equal(speech.enabled, false);
  speech.speak('Tidak boleh berbunyi');
  assert.equal(speech.queue.length, 0);
});

test('radar no longer depends on the key-walled CARTO basemap', async () => {
  const source = await readFile(new URL('../js/radar.js', import.meta.url), 'utf8');
  assert.equal(source.includes('cartocdn'), false);
  assert.ok(source.includes('arcgisonline.com'));
});

test('setup exposes the voice narration control', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="tts-select"'));
  assert.ok(html.includes('value="en-GB"'));
  assert.ok(html.includes('name="referrer" content="no-referrer"'));
});

test('speech queue plays every chunk through the cloud endpoint', async () => {
  class FakeAudio {
    constructor() { this.urls = []; this._onended = null; this._onerror = null; }
    set onended(fn) { this._onended = fn; }
    get onended() { return this._onended; }
    set onerror(fn) { this._onerror = fn; }
    get onerror() { return this._onerror; }
    set src(value) {
      this.urls.push(value);
      setTimeout(() => this._onended && this._onended(), 0);
    }
    get src() { return this.urls[this.urls.length - 1] || ''; }
    load() {}
    play() { return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
  }

  const speech = new Speech();
  speech.setVoice('en-GB');
  const audio = new FakeAudio();
  speech.audio = audio;
  const script = 'Rain is moving in from the west across the whole metro area. '
    + 'Take an umbrella if you are heading out this evening, especially after eight. '
    + 'Winds will stay light and temperatures will hold near thirty degrees overnight. '
    + 'Tomorrow looks drier with a few bright spells in the afternoon.';
  const expected = chunkText(script).length;
  assert.ok(expected > 1, 'script should need more than one request');
  speech.speak(script);

  for (let i = 0; i < 40 && (speech.running || speech.queue.length); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  assert.equal(audio.urls.length, expected);
  for (const url of audio.urls) {
    assert.ok(url.startsWith('https://translate.google.com/translate_tts?'));
    assert.ok(url.includes('tl=en-GB'));
    assert.ok(url.includes('client=tw-ob'));
  }
  assert.equal(speech.running, false);
  assert.equal(speech.queue.length, 0);
});

test('narration length is estimated so pages can hold for the voice', () => {
  assert.equal(estimateSpeechMs(''), 0);
  assert.equal(estimateSpeechMs('   '), 0);

  const short = estimateSpeechMs('Rain is on the way.');
  assert.ok(short > 0);

  const long = estimateSpeechMs(
    'Rain is moving in from the west across the whole metro area. Take an umbrella '
    + 'if you are heading out this evening, especially after eight.',
  );
  assert.ok(long > short, 'a longer script must take longer to speak');

  // More text and more chunks both cost more time.
  const sentence = 'It rains on and off through the afternoon. ';
  const oneChunk = sentence;
  const manyChunks = sentence.repeat(8);
  assert.ok(chunkText(manyChunks).length >= 2, 'fixture must need several requests');
  assert.ok(estimateSpeechMs(manyChunks) > estimateSpeechMs(oneChunk));
});

test('speak resolves only when the whole script has been read', async () => {
  class FakeAudio {
    constructor() { this.urls = []; this._onended = null; this._onerror = null; }
    set onended(fn) { this._onended = fn; }
    get onended() { return this._onended; }
    set onerror(fn) { this._onerror = fn; }
    get onerror() { return this._onerror; }
    set src(value) {
      this.urls.push(value);
      setTimeout(() => this._onended && this._onended(), 0);
    }
    get src() { return this.urls[this.urls.length - 1] || ''; }
    load() {}
    play() { return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
  }

  const speech = new Speech();
  speech.setVoice('id');
  const audio = new FakeAudio();
  speech.audio = audio;
  const script = 'Hari ini berawan di Palembang dengan suhu tiga puluh derajat. '
    + 'Angin bertiup pelan dari arah tenggara. Malam ini langit tetap berawan '
    + 'dan suhu turun sedikit menjelang pagi.';

  const done = speech.speak(script);
  assert.equal(typeof done.then, 'function', 'speak must be awaitable');
  assert.equal(await done, true);
  assert.equal(audio.urls.length, chunkText(script).length);
  assert.equal(speech.speaking, false);
});

test('a cancelled narration resolves false and releases the music duck', async () => {
  class SlowAudio {
    constructor() { this._onended = null; this._onerror = null; this.paused = false; }
    set onended(fn) { this._onended = fn; }
    get onended() { return this._onended; }
    set onerror(fn) { this._onerror = fn; }
    get onerror() { return this._onerror; }
    set src(value) { this._src = value; }
    get src() { return this._src || ''; }
    load() {}
    play() { return Promise.resolve(); }
    pause() { this.paused = true; }
    removeAttribute() {}
  }

  const events = [];
  const speech = new Speech({
    onStart: () => events.push('start'),
    onEnd: (failed) => events.push(`end:${failed}`),
    onError: () => events.push('error'),
  });
  speech.setVoice('en-US');
  const audio = new SlowAudio();
  speech.audio = audio;

  const done = speech.speak('Right now: partly cloudy, thirty degrees.');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(speech.speaking, true, 'chunk is still playing');

  speech.cancel();
  assert.equal(await done, false, 'cancel resolves the promise');
  assert.deepEqual(events, ['start', 'end:false'], 'music must be un-ducked, no error toast');
  assert.equal(speech.speaking, false);
  assert.equal(audio.paused, true);
});

test('speaking again replaces the previous script without an error toast', async () => {
  class SlowAudio {
    constructor() { this._onended = null; this._onerror = null; }
    set onended(fn) { this._onended = fn; }
    get onended() { return this._onended; }
    set onerror(fn) { this._onerror = fn; }
    get onerror() { return this._onerror; }
    set src(value) { this._src = value; }
    get src() { return this._src || ''; }
    load() {}
    play() { return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
  }
  const errors = [];
  const speech = new Speech({ onError: (error) => errors.push(error) });
  speech.setVoice('en-GB');
  speech.audio = new SlowAudio();

  const first = speech.speak('The first page script keeps talking for a while.');
  await new Promise((resolve) => setTimeout(resolve, 10));
  const second = speech.speak('The next page.');
  assert.equal(await first, false, 'the replaced script resolves false');
  speech.cancel();
  assert.equal(await second, false);
  assert.equal(errors.length, 0);
});

test('the show holds each page until its narration ends', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.match(app, /estimateSpeechMs/, 'the page hold must account for the script length');
  assert.match(app, /narrationHold\(segment\.dur, script\)/);
  assert.match(app, /Promise\.race\(\[\s*narration/, 'the loop must await the narration');
  assert.doesNotMatch(
    app,
    /if \(!\(await sleep\(segment\.dur, token\)\)\) return;\n\n\s*speech\.cancel\(\);/,
    'the old "cancel the voice at the page boundary" behaviour must be gone',
  );
});

test('a broken chunk does not swallow the rest of the script', async () => {
  class FlakyAudio {
    constructor() { this.count = 0; this._onended = null; this._onerror = null; }
    set onended(fn) { this._onended = fn; }
    get onended() { return this._onended; }
    set onerror(fn) { this._onerror = fn; }
    get onerror() { return this._onerror; }
    set src(value) {
      this.count += 1;
      this._src = value;
      if (this.count === 2) setTimeout(() => this._onerror && this._onerror({ type: 'error' }), 0);
      else setTimeout(() => this._onended && this._onended(), 0);
    }
    get src() { return this._src || ''; }
    load() {}
    play() { return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
  }

  const errors = [];
  const speech = new Speech({ onError: (error) => errors.push(error) });
  setVoices([fromServerVoice({ id: 'en-single', provider: 'google', locale: 'en', language: 'en' })]);
  speech.setVoice('en-single');        // single endpoint language: no retries
  const audio = new FlakyAudio();
  speech.audio = audio;
  const script = 'Rain is moving in from the west across the whole metro area. '
    + 'Take an umbrella if you are heading out this evening, especially after eight. '
    + 'Winds will stay light and temperatures will hold near thirty degrees overnight. '
    + 'Tomorrow looks drier with a few bright spells in the afternoon. '
    + 'The weekend brings another band of showers from the northwest.';

  const done = speech.speak(script);
  assert.equal(await done, false, 'a failed chunk is reported');
  assert.equal(errors.length, 1, 'one toast, not one per chunk');
  assert.equal(audio.count, chunkText(script).length, 'every chunk after the broken one was still requested');
  assert.equal(speech.speaking, false);
  resetVoices();
});

test('an unreachable service stops after the first chunk', async () => {
  class DeadAudio {
    constructor() { this.count = 0; this._onended = null; this._onerror = null; }
    set onended(fn) { this._onended = fn; }
    get onended() { return this._onended; }
    set onerror(fn) { this._onerror = fn; }
    get onerror() { return this._onerror; }
    set src(value) {
      this.count += 1;
      this._src = value;
      setTimeout(() => this._onerror && this._onerror({ type: 'error' }), 0);
    }
    get src() { return this._src || ''; }
    load() {}
    play() { return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
  }

  const speech = new Speech();
  setVoices([fromServerVoice({ id: 'en-single', provider: 'google', locale: 'en', language: 'en' })]);
  speech.setVoice('en-single');
  const audio = new DeadAudio();
  speech.audio = audio;
  const done = speech.speak('First sentence. Second sentence. Third sentence. Fourth sentence.');
  assert.equal(await done, false);
  assert.equal(audio.count, 1, 'no point in hammering a dead service');
  resetVoices();
});

test('the voice pace is learned from real playback', () => {
  const speech = new Speech();
  const script = 'a'.repeat(110);
  const before = speech.estimate(script);
  assert.ok(Math.abs(before - estimateSpeechMs(script)) < 1, 'defaults are used until something played');

  // The real chunk took 11 s for 110 characters (~10 chars/s, 0.8 s latency).
  speech.learn(110, { playedMs: 11000, latencyMs: 800 });
  const rate = speech.rateCharsPerSecond;
  assert.ok(rate > 8 && rate < 13, `learned rate ${rate} chars/s`);
  const after = speech.estimate(script);
  assert.ok(after > before, 'a slow voice must extend the page hold');
  assert.ok(after >= 11000, `estimate ${after} must cover the measured 11 s`);

  // Noise (an instantly finished element) is ignored.
  const stable = speech.rateCharsPerSecond;
  speech.learn(50, { playedMs: 90, latencyMs: 10 });
  assert.equal(speech.rateCharsPerSecond, stable);
  speech.learn(50, null);
  assert.equal(speech.rateCharsPerSecond, stable);
});

test('a hung chunk cannot freeze the narration queue', async () => {
  class HungAudio {
    constructor() { this._onended = null; this._onerror = null; }
    set onended(fn) { this._onended = fn; }
    get onended() { return this._onended; }
    set onerror(fn) { this._onerror = fn; }
    get onerror() { return this._onerror; }
    set src(value) { this._src = value; }   // never ends, never errors
    get src() { return this._src || ''; }
    load() {}
    play() { return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
  }

  const errors = [];
  const speech = new Speech({ onError: (error) => errors.push(error) });
  speech.setVoice('en-GB');
  speech.chunkTimeoutMs = 120;
  speech.audio = new HungAudio();

  const done = speech.speak('This chunk never finishes playing.');
  const result = await done;
  assert.equal(result, false, 'a timeout is reported as a failure');
  assert.equal(errors.length, 1);
  assert.equal(speech.speaking, false);
});

/* ------------------------------------------------------------------ *
 * IntelliStar 1 style products: almanac & air quality
 * ------------------------------------------------------------------ */

test('the almanac shows sun times, day length and the UV peak', () => {
  const almanac = buildAlmanac(fixture, { lang: 'id', units: 'metric' });
  assert.match(almanac.sunrise, /^\d{2}:\d{2}$/);
  assert.match(almanac.sunset, /^\d{2}:\d{2}$/);
  assert.match(almanac.high, /^-?\d+°$/);
  assert.match(almanac.low, /^-?\d+°$/);
  assert.ok(almanac.uv.key);
  assert.ok(almanac.uv.label.length > 1);

  const english = buildAlmanac(fixture, { lang: 'en', units: 'imperial' });
  if (/\d/.test(english.sunrise)) assert.match(english.sunrise, /(AM|PM)$/);

  // Missing solar data must not throw or print "NaN".
  const empty = buildAlmanac({ daily: {} }, { lang: 'id' });
  for (const value of [empty.sunrise, empty.sunset, empty.daylight, empty.high, empty.low]) {
    assert.equal(value, value === '—' ? value : value);
    assert.doesNotMatch(String(value), /NaN|undefined/);
  }
});

test('day length and the UV scale are formatted for humans', () => {
  assert.equal(formatDaylight(44400, 'id'), '12 j 20 mnt');
  assert.equal(formatDaylight(44400, 'en'), '12 h 20 min');
  assert.equal(formatDaylight(NaN, 'id'), '—');
  assert.equal(uvBand(1, 'id').key, 'low');
  assert.equal(uvBand(4, 'en').key, 'moderate');
  assert.equal(uvBand(7, 'id').key, 'high');
  assert.equal(uvBand(9, 'id').key, 'veryHigh');
  assert.equal(uvBand(12, 'en').key, 'extreme');
  assert.equal(uvBand(NaN, 'id').key, 'unknown');
});

test('air quality maps onto the six EPA bands', () => {
  const colours = new Set();
  for (const [aqi, key] of [[20, 'good'], [80, 'moderate'], [130, 'usg'], [180, 'unhealthy'], [260, 'veryUnhealthy'], [420, 'hazardous']]) {
    const category = aqiCategory(aqi, 'en');
    assert.equal(category.key, key, `AQI ${aqi}`);
    colours.add(category.color);
  }
  assert.equal(colours.size, 6, 'every band needs its own colour');
  assert.equal(aqiCategory(NaN, 'id').key, 'unknown');
});

test('an air quality payload becomes the page model', () => {
  const model = buildAirQuality({
    current: {
      us_aqi: 62,
      pm2_5: 18.4,
      pm10: 40,
      ozone: 55,
      nitrogen_dioxide: 12,
      time: '2026-12-11T08:00',
    },
  }, { lang: 'id' });
  assert.equal(model.aqi, 62);
  assert.equal(model.category.key, 'moderate');
  assert.equal(model.category.label, 'Sedang');
  assert.equal(model.pollutants.length, 4);
  assert.ok(model.pollutants.every((p) => Number.isFinite(p.value)));
  assert.equal(model.primary.label, 'PM2.5', 'the pollutant nearest its good-band limit wins');

  const unavailable = buildAirQuality({}, { lang: 'en' });
  assert.equal(unavailable.aqi, null);
  assert.equal(unavailable.category.key, 'unknown');
});

test('air quality is fetched keylessly and degrades to null', async () => {
  const originalFetch = globalThis.fetch;
  let requested = '';
  globalThis.fetch = async (input) => {
    requested = String(input);
    return { ok: true, status: 200, json: async () => ({ current: { us_aqi: 20, pm2_5: 8 } }) };
  };
  try {
    const data = await fetchAirQuality(-2.99, 104.75);
    assert.equal(data.current.us_aqi, 20);
    assert.ok(requested.startsWith('https://air-quality-api.open-meteo.com/v1/air-quality?'));
    assert.ok(requested.includes('current=us_aqi'));
    assert.ok(requested.includes('latitude=-2.9900'));
    assert.equal(requested.includes('apikey'), false, 'no API key is needed');
  } finally {
    globalThis.fetch = originalFetch;
  }

  globalThis.fetch = async () => { throw new Error('offline'); };
  try {
    assert.equal(await fetchAirQuality(0, 0), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the new products are narrated and translated', async () => {
  const vm = buildViewModel(fixture, { lang: 'id', units: 'metric', place });
  const almanac = narrationFor('almanac-page', vm, 'id');
  assert.match(almanac, /terbit/);
  assert.match(almanac, /terbenam/);
  const air = narrationFor('air-page', vm, 'id', {
    air: { aqi: 62, category: { label: 'Sedang' }, primary: { label: 'PM2.5', value: 18 } },
  });
  assert.match(air, /62/);
  assert.match(air, /Sedang/);
  assert.match(narrationFor('air-page', vm, 'id', {}), /belum tersedia/);

  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of ['almanac-page', 'air-page', 'air-aqi', 'air-pollutants', 'almanac-sunrise']) {
    assert.ok(html.includes(`id="${id}"`), `index.html needs #${id}`);
  }
  assert.ok(html.includes('radar-legend'), 'the radar page carries an intensity legend');
  assert.ok(html.includes('data-i18n="page.almanac"'));
  assert.ok(html.includes('data-i18n="page.air"'));
});

/* ------------------------------------------------------------------ *
 * Show length dial (60 / 90 / 120 s)
 * ------------------------------------------------------------------ */

test('the duration dial rescales a flavor to the requested length', () => {
  const day = buildSegments('auto', { isDay: true, alerts: 0 });
  const builtIn = flavorDuration(day);

  for (const target of [60, 90, 120]) {
    const fitted = fitDuration(day, target);
    const total = flavorDuration(fitted);
    assert.equal(fitted.length, day.length, 'no page is dropped');
    assert.deepEqual(fitted.map((s) => s.id), day.map((s) => s.id), 'order is preserved');
    assert.ok(
      Math.abs(total - target * 1000) <= target * 1000 * 0.08,
      `${target}s target landed at ${Math.round(total / 1000)}s`,
    );
    for (const segment of fitted) {
      assert.ok(segment.dur >= SEGMENT_MIN_MS, `${segment.id} is not a blink`);
      assert.ok(segment.dur <= SEGMENT_MAX_MS, `${segment.id} is not a stall`);
    }
    assert.equal(day[0].dur, 9000, 'the source flavor is not mutated');
  }

  assert.ok(flavorDuration(fitDuration(day, 60)) < flavorDuration(day));
  assert.ok(flavorDuration(fitDuration(day, 120)) > flavorDuration(day));
  assert.ok(flavorDuration(fitDuration(day, 60)) < builtIn + 1);

  // "auto" (null / 0 / garbage) keeps the built-in timing.
  assert.deepEqual(fitDuration(day, null).map((s) => s.dur), day.map((s) => s.dur));
  assert.deepEqual(fitDuration(day, 0).map((s) => s.dur), day.map((s) => s.dur));
  assert.deepEqual(fitDuration(day, 'x').map((s) => s.dur), day.map((s) => s.dur));
  assert.deepEqual(fitDuration([], 60), []);
});

test('every segment is still reachable when the show is squeezed', () => {
  const full = buildSegments('full', { isDay: false, alerts: 2 });
  const fitted = fitDuration(full, 60);
  assert.equal(fitted[0].id, 'multipleAlerts');
  assert.ok(fitted.every((segment) => SEGMENTS[segment.id].page === segment.page));
});

/* ------------------------------------------------------------------ *
 * LDL (lower display line)
 * ------------------------------------------------------------------ */

test('the LDL reads its labels and markup from the page', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="ldl-select"'), 'LDL type selector exists');
  assert.ok(html.includes('id="ldl-container"'));
  assert.ok(html.includes('id="ldl-a"') && html.includes('id="ldl-b"'));
  assert.ok(html.includes('id="crawl-viewport"'), 'the marquee still has its own box');

  const css = await readFile(new URL('../css/crawl.css', import.meta.url), 'utf8');
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(css.includes('.ldl-both') && css.includes('.ldl-obs') && css.includes('.ldl-crawl'));

  // The observation block must never be squeezed: a shrinking flex item is what
  // cut "Pressure 1010 mb" off mid-word in the live preview.
  assert.ok(
    !/#ldl-container\s*\{[^}]*max-width:\s*62%/.test(css),
    'the LDL block does not cap itself at 62% of the bar',
  );
  assert.ok(
    /#ldl-container\s*\{[^}]*flex:\s*0 0 auto/.test(css),
    'the LDL block keeps its natural width',
  );
  assert.ok(
    /#crawl-viewport\s*\{[^}]*min-width:\s*0/.test(css),
    'the crawl viewport is the part that gives up space',
  );

  // Readings render as a label over a value so the reference LDL can set the
  // gold header and the big number separately.
  assert.ok(app.includes("className = 'ldl-label'"), 'LDL builds a label span');
  assert.ok(app.includes("className = 'ldl-value'"), 'LDL builds a value span');

  for (const key of ['both', 'obs', 'crawl', 'off']) {
    assert.ok(t('id', `ldl.${key}`).length > 0, `id ldl.${key}`);
    assert.ok(t('en', `ldl.${key}`).length > 0, `en ldl.${key}`);
    assert.ok(html.includes(`value="${key}"`) || html.includes(`ldl-${key}`) || key === 'off');
  }
  for (const key of ['temp', 'feels', 'humidity', 'dew', 'wind', 'gusts', 'pressure', 'visibility']) {
    assert.notEqual(t('id', `ldl.${key}`), `ldl.${key}`, `id ldl.${key} translated`);
    assert.notEqual(t('en', `ldl.${key}`), `ldl.${key}`, `en ldl.${key} translated`);
  }
});

/* ------------------------------------------------------------------ *
 * Regional map
 * ------------------------------------------------------------------ */

test('nearby cities come from the built-in list when the map service is down', () => {
  const near = nearbyPlaces(-2.9909, 104.7565, 600, 6);
  assert.ok(near.length >= 3);
  assert.equal(near[0].name, 'Palembang', 'the selected city is the closest match');
  assert.ok(near.every((city) => city.distanceKm <= 600));
  const distances = near.map((city) => city.distanceKm);
  assert.deepEqual(distances, [...distances].sort((a, b) => a - b), 'sorted by distance');

  const jkt = haversineKm({ lat: -2.9909, lon: 104.7565 }, { lat: -6.2088, lon: 106.8456 });
  assert.ok(jkt > 400 && jkt < 460, `Palembang→Jakarta ≈ ${Math.round(jkt)} km`);
  assert.equal(haversineKm({ lat: 0, lon: 0 }, { lat: 0, lon: 0 }), 0);
  assert.equal(nearbyPlaces(0, 0, 10).length, 0, 'empty ocean has no neighbours');
});

test('the regional model pairs each town with its current conditions', () => {
  const model = buildRegionalModel(
    {
      center: { name: 'Palembang', lat: -2.9909, lon: 104.7565 },
      cities: [
        { name: 'Jambi', lat: -1.6, lon: 103.6 },
        { name: 'Bandar Lampung', lat: -5.43, lon: 105.26 },
        { name: 'Nowhere', lat: 0, lon: 0 },
      ],
    },
    {
      units: 'metric',
      lang: 'id',
      forecasts: [
        { current: { temperature_2m: 31, weather_code: 2, is_day: 1 } },
        { current: { temperature_2m: 29, weather_code: 61, is_day: 1 } },
        { current: { temperature_2m: 27, weather_code: 3, is_day: 0 } },
        {},
      ],
    },
  );

  assert.equal(model.points.length, 3, 'points without a temperature are dropped');
  assert.equal(model.points[0].center, true);
  assert.equal(model.points[0].name, 'Palembang');
  assert.equal(model.points[0].temp, '31°');
  assert.equal(model.points[0].icon, 'partlycloudy');
  assert.equal(model.points[1].name, 'Jambi');
  assert.equal(model.points[1].icon, 'chancerain');
  assert.equal(model.points[2].icon, 'nt_cloudy');
  assert.equal(model.points[1].center, false);

  const imperial = buildRegionalModel(
    { center: { name: 'Miami', lat: 25.7, lon: -80.2 }, cities: [] },
    { units: 'imperial', lang: 'en', forecasts: [{ current: { temperature_2m: 30, weather_code: 0, is_day: 1 } }] },
  );
  assert.equal(imperial.points[0].temp, '86°');
});

test('nearby cities and their forecasts are fetched without an API key', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    if (String(input).includes('overpass')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          elements: [
            { lat: -1.6, lon: 103.6, tags: { name: 'Jambi', place: 'city', population: '600000' } },
            { lat: -5.43, lon: 105.26, tags: { name: 'Bandar Lampung', place: 'city', population: '1100000' } },
            { lat: -2.98, lon: 104.75, tags: { name: 'Palembang', place: 'city', population: '1700000' } },
            { lat: -3.0, lon: 104.7, tags: { place: 'town' } },
            { lat: -3.0, lon: 104.7, tags: { name: 'Palembang' } },
          ],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ([
        { current: { temperature_2m: 31, weather_code: 2, is_day: 1 } },
        { current: { temperature_2m: 30, weather_code: 1, is_day: 1 } },
      ]),
    };
  };

  try {
    const cities = await fetchNearbyCities(-2.9909, 104.7565, { radiusKm: 350, limit: 2 });
    assert.equal(cities.length, 2, 'limit respected');
    assert.equal(cities[0].name, 'Palembang', 'biggest population first');
    assert.ok(calls[0].url.includes('overpass-api.de'), 'keyless OpenStreetMap service');
    assert.equal(calls[0].url.includes('apikey'), false);
    assert.ok(String(calls[0].init.body).includes('city%7Ctown'), 'only cities and towns are queried');

    const forecasts = await fetchMultiPointCurrent([
      { lat: -2.9909, lon: 104.7565 },
      { lat: -1.6, lon: 103.6 },
    ]);
    assert.equal(forecasts.length, 2);
    const url = calls[1].url;
    assert.ok(url.startsWith('https://api.open-meteo.com/v1/forecast?'));
    assert.ok(url.includes('latitude=-2.9909%2C-1.6000'), `multiple coordinates in one call: ${url}`);
    assert.ok(url.includes('current=temperature_2m'));
    assert.equal(url.includes('apikey'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }

  globalThis.fetch = async () => { throw new Error('offline'); };
  try {
    assert.deepEqual(await fetchNearbyCities(0, 0), []);
    assert.deepEqual(await fetchMultiPointCurrent([{ lat: 0, lon: 0 }]), []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the regional page ships with its own segment and styles', async () => {
  assert.equal(SEGMENTS.regional.page, 'regional-page');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="regional-page"'));
  assert.ok(html.includes('id="regional-container"'));
  assert.ok(html.includes('css/regional.css'));
  assert.ok(html.includes('data-i18n="page.regional"'));
  assert.notEqual(t('id', 'regional.unavailable'), 'regional.unavailable');
  const css = await readFile(new URL('../css/regional.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.regional-pin'));
  assert.ok(css.includes('.regional-pin.is-center'));
});

/* ------------------------------------------------------------------ *
 * English (US) narration — EAS Tools [VT] James
 * ------------------------------------------------------------------ */

test('English (US) uses the EAS Tools voice, the others keep their engine', () => {
  const us = TTS_VOICES.find((voice) => voice.id === 'en-US');
  assert.equal(us.eas, true);
  assert.equal(EAS_TTS.voice, 'james');
  assert.equal(EAS_TTS.voiceLabel, '[VT] James');
  assert.ok(EAS_TTS.endpoint.startsWith('https://wagspuzzle.space/tools/eas-tts/'));
  assert.equal(TTS_VOICES.find((voice) => voice.id === 'id').eas, undefined, 'Indonesian is unchanged');
  assert.equal(TTS_VOICES.find((voice) => voice.id === 'en-GB').eas, undefined, 'English (UK) is unchanged');
  assert.equal(t('en', 'tts.enUS'), 'English (US)');
  assert.notEqual(t('id', 'tts.easHint'), 'tts.easHint');
  assert.notEqual(t('en', 'tts.easHint'), 'tts.easHint');
});

test('narration text is made safe for the VoiceText engine', () => {
  assert.equal(easText('  Showers <b>likely</b> & 80 °F.  '), 'Showers likely and 80 °F.');
  assert.equal(easText('AT&T'), 'AT and T');
  assert.equal(easText('line\nbreak\ttab'), 'line break tab');
  assert.equal(easText(''), '');
});

test('the request body matches what the EAS Tools service expects', () => {
  const body = new URLSearchParams(easFormBody('Partly cloudy today.'));
  assert.equal(body.get('text'), 'Partly cloudy today.');
  assert.equal(body.get('voice'), 'james');
  assert.equal(body.get('useOverrideTZ'), 'UTC');
  assert.equal(easFormBody('x', 'paul').includes('voice=paul'), true);
});

test('the HTML answer of the service is understood', () => {
  const html = '<div id="downloadlink"><a href="audio/abc.wav" download>Download</a></div>';
  assert.equal(extractEasDownloadLink(html), 'audio/abc.wav');
  assert.equal(extractEasDownloadLink('<p>no link</p>'), null);
  assert.equal(
    extractEasError('<span id="jsonErrorMsg"><b>Exact error:</b> daily limit reached</span>').includes('daily limit'),
    true,
  );
  assert.equal(extractEasError('<p>ok</p>'), null);
});

test('the long-chunk limit keeps a page to a couple of requests', () => {
  const page = 'Scattered thunderstorms this afternoon with a high near eighty. '.repeat(9);
  const easChunks = chunkText(page, EAS_TTS.chunkLimit);
  const googleChunks = chunkText(page, 170);
  assert.ok(easChunks.length >= 1);
  assert.ok(easChunks.length < googleChunks.length, 'fewer requests than the 170-character engine');
  assert.equal(easChunks.join(' ').replace(/\s+/g, ' '), page.replace(/\s+/g, ' ').trim());
});

test('the proxy path is same-origin so a static host can fall back', () => {
  assert.equal(ttsProxyUrl(), 'api/tts');
  assert.equal(EAS_TTS.proxyPath, 'api/tts');
});

test('audio is fetched, unwrapped from the HTML answer, and cached', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes('api/tts')) {
      return { ok: false, status: 404, headers: { get: () => 'text/html' } };
    }
    if (url.includes('handler=toolkit')) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'text/html; charset=utf-8' },
        text: async () => '<span id="downloadlink"><a href="audio/narration.wav" download>x</a></span>',
      };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'audio/wav' },
      blob: async () => new Blob([new Uint8Array([82, 73, 70, 70])], { type: 'audio/wav' }),
    };
  };

  try {
    const first = await easAudioUrl('Cloudy with a chance of rain tonight.');
    assert.ok(first.startsWith('blob:'), 'a playable object URL');
    const direct = calls.find((call) => call.url.includes('handler=toolkit'));
    assert.ok(direct, 'the service itself was called after the proxy was missing');
    assert.equal(direct.init.method, 'POST');
    assert.equal(direct.init.headers['Content-Type'], 'application/x-www-form-urlencoded');
    assert.ok(String(direct.init.body).includes('voice=james'));
    assert.ok(calls.some((call) => call.url.endsWith('/tools/eas-tts/audio/narration.wav')), 'audio file fetched');

    const countAfterFirst = calls.length;
    const second = await easAudioUrl('Cloudy with a chance of rain tonight.');
    assert.equal(second, first, 'the same chunk reuses the rendered audio');
    assert.equal(calls.length, countAfterFirst, 'no extra request for a cached chunk');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the local proxy is preferred when the server provides it', async () => {
  resetEasProxyProbe();
  const originalFetch = globalThis.fetch;
  let directCalls = 0;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('handler=toolkit')) directCalls += 1;
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'audio/wav' },
      blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/wav' }),
      text: async () => '',
    };
  };
  try {
    const url = await easAudioUrl('Light wind from the east.');
    assert.ok(url.startsWith('blob:'));
    assert.equal(directCalls, 0, 'the proxy answered, so the service was not called directly');
  } finally {
    globalThis.fetch = originalFetch;
    resetEasProxyProbe();
  }
});

test('the setup screen explains which voice is used', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('data-i18n="tts.easHint"'));
  assert.ok(html.includes('value="en-US"'));
});

/* ------------------------------------------------------------------ *
 * GeoNames place search
 * ------------------------------------------------------------------ */

test('GeoNames is queried keylessly with a prefix search', () => {
  const url = new URL(buildGeoNamesUrl('Palem', 'id', 'tester'));
  assert.equal(url.origin + url.pathname, 'https://secure.geonames.org/searchJSON');
  assert.equal(url.searchParams.get('name_startsWith'), 'Palem');
  assert.equal(url.searchParams.get('username'), 'tester');
  assert.equal(url.searchParams.get('featureClass'), 'P');
  assert.equal(url.searchParams.get('orderby'), 'population');
  assert.equal(url.searchParams.get('lang'), 'id');
  assert.equal(url.searchParams.get('apikey'), null, 'GeoNames needs no API key');
  assert.equal(new URL(buildGeoNamesUrl('Miami', 'en')).searchParams.get('lang'), 'en');
});

test('GeoNames records become the same place shape as the other sources', () => {
  const place = normalizeGeoNamesPlace({
    geonameId: 1633,
    name: 'Palembang',
    lat: '-2.91667',
    lng: '104.7458',
    countryName: 'Indonesia',
    countryCode: 'id',
    adminName1: 'Sumatera Selatan',
    population: 1700000,
    fcode: 'PPLA2',
  });
  assert.equal(place.id, 'gn-1633');
  assert.equal(place.name, 'Palembang');
  assert.equal(place.region, 'Sumatera Selatan');
  assert.equal(place.country, 'Indonesia');
  assert.equal(place.countryCode, 'ID');
  assert.equal(place.lat, -2.91667);
  assert.equal(place.lon, 104.7458);
  assert.equal(place.population, 1700000);
  assert.equal(place.featureCode, 'PPLA2');
  assert.equal(place.source, 'geonames');
  assert.equal(normalizeGeoNamesPlace({ name: 'Nowhere' }), null, 'records without coordinates are dropped');
  assert.equal(geonamesFeatureCode('PPLC'), 'PPLC');
  assert.equal(geonamesFeatureCode('PPLA3'), 'PPLA2');
  assert.equal(geonamesFeatureCode(undefined), 'PPL');
});

test('a GeoNames hit is merged into the search results', async () => {
  const originalFetch = globalThis.fetch;
  const hosts = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    hosts.push(new URL(url).host);
    if (url.includes('secure.geonames.org')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          geonames: [
            { geonameId: 1213, name: 'Palembang', lat: '-2.99', lng: '104.75', countryName: 'Indonesia', countryCode: 'ID', adminName1: 'Sumatera Selatan', population: 1700000, fcode: 'PPLA2' },
            { geonameId: 1214, name: 'Palembang Dua', lat: '-3.2', lng: '104.2', countryName: 'Indonesia', countryCode: 'ID', adminName1: 'Sumatera Selatan', population: 2000, fcode: 'PPL' },
          ],
        }),
      };
    }
    if (url.includes('geocoding-api.open-meteo.com')) {
      return { ok: true, status: 200, json: async () => ({ results: [] }) };
    }
    if (url.includes('photon.komoot.io')) {
      return { ok: true, status: 200, json: async () => ({ features: [] }) };
    }
    throw new Error(`unexpected ${url}`);
  };
  try {
    // "Tekamah" is not in the offline list, so the network chain runs.
    const results = await searchPlaces('Tekamah', 'en');
    assert.ok(hosts.some((host) => host === 'secure.geonames.org'), 'GeoNames was asked');
    const names = results.map((place) => place.name);
    assert.ok(names.includes('Palembang'));
    assert.ok(names.includes('Palembang Dua'));
    assert.equal(results[0].name, 'Palembang', 'the biggest place ranks first');
    assert.ok(results[0].lat < 0 && results[0].lon > 100);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

/* ------------------------------------------------------------------ *
 * 7 day outlook layout
 * ------------------------------------------------------------------ */

test('the seven day strip is one flex row instead of floats', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="forecast-container"'), 'a single strip container');
  assert.equal(html.includes('forecast-left-container'), false, 'no split containers');
  assert.equal(html.includes('forecast-right-container'), false);
  assert.equal(html.includes('style="float: right;"'), false, 'no inline floats');
  for (let day = 0; day < 7; day += 1) {
    assert.ok(html.includes(`id="day${day}-container"`), `day ${day} exists`);
  }
  assert.equal(html.includes('day7-container'), false);

  const css = await readFile(new URL('../css/outlook.css', import.meta.url), 'utf8');
  assert.ok(/\.outlook-strip\s*\{[^}]*display:\s*flex/.test(css), 'the strip is a flex row');
  assert.ok(/\.outlook-day\s*\{[^}]*flex:\s*1 1 0/.test(css), 'days share the width equally');
  assert.equal(/width:\s*172px/.test(css), false, 'no fixed column width that can overflow');

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("hidePage($('7day-page'))"), 'the page leaves before the ending slogan');
  assert.ok(app.includes("$('forecast-container').classList.add('hidden')"));
});

test('the suggestion list is an explicit picker', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("'setup.results'"), 'the list announces how many results there are');
  assert.ok(app.includes('renderPlaceChoices(results, typed)'), 'an ambiguous query opens the list');
  assert.ok(app.includes("if (results.length > 1)"), 'the first result is no longer picked silently');
  assert.ok(app.includes("event.preventDefault();\n      pickFromInput();"),
    'Enter resolves the place instead of blind-submitting');

  const css = await readFile(new URL('../css/setup.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.suggestion-head'));
  assert.ok(css.includes('.suggestion-badge'));

  for (const lang of ['id', 'en']) {
    assert.notEqual(t(lang, 'setup.results', { count: 2, query: 'X' }), 'setup.results');
    assert.notEqual(t(lang, 'setup.pickLocation'), 'setup.pickLocation');
    assert.notEqual(t(lang, 'setup.chooseFirst'), 'setup.chooseFirst');
    assert.notEqual(t(lang, 'setup.selectedBadge'), 'setup.selectedBadge');
  }
});

test('alerts carry real EAS attributes (SAME code, header, ordering)', async () => {
  const eas = await import('../js/alerts.js');

  assert.equal(eas.eventCode('Tornado Warning'), 'TOR');
  assert.equal(eas.eventCode('Severe Thunderstorm Watch'), 'SVA');
  assert.equal(eas.eventCode('Not A Real Event'), null);

  const header = eas.sameHeader(
    {
      event: 'Tornado Warning',
      onset: '2026-12-11T22:15:00Z',
      ends: '2026-12-11T22:45:00Z',
      senderName: 'NWS Topeka KS',
      sameCodes: ['201770', '201131', '123'],
    },
    new Date('2026-12-11T22:15:00Z'),
  );
  assert.match(header, /^ZCZC-WXR-TOR-201770-201131\+0030-3452215-[A-Z0-9/]{8}-$/, header);

  assert.equal(eas.samePurgeTime(30), '0030');
  assert.equal(eas.samePurgeTime(90), '0130');
  assert.equal(eas.samePurgeTime(99999), '6000');
  assert.equal(eas.samePurgeTime(1), '0015');

  assert.equal(eas.senderCode({ senderName: 'NWS Topeka KS' }), 'NWST/NWS');
  assert.equal(eas.senderCode({ sender: 'GDACS' }), 'GDAC/NWS');

  const sorted = eas.sortAlerts([
    { event: 'Flood Advisory', severity: 'Minor' },
    { event: 'Tornado Warning', severity: 'Extreme' },
    { event: 'Tropical Cyclone', severity: 'orange' },
  ]);
  assert.deepEqual(sorted.map((a) => a.event), ['Tornado Warning', 'Tropical Cyclone', 'Flood Advisory']);

  assert.equal(eas.gdacsEventName('TC', 'id'), 'Siklon Tropis');
  assert.equal(eas.gdacsEventName('TC', 'en'), 'Tropical Cyclone');
  assert.equal(eas.gdacsEventName('XX', 'en'), 'Natural hazard');
});

test('the alert page shows the EAS strip and localised labels', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="alert-eas"'));
  assert.ok(html.includes('id="alert-eas-header"'));

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('sameHeader(top)'), 'the SAME header is rendered');
  assert.ok(app.includes('sortAlerts(alerts)'), 'alerts are ordered by severity');
  assert.ok(app.includes("'alert.instruction'"), 'instructions are shown');

  const tts = await readFile(new URL('../js/tts.js', import.meta.url), 'utf8');
  assert.ok(tts.includes("'tts.alertUntil'"), 'the narration names the expiry time');

  const css = await readFile(new URL('../css/alert.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.alert-eas-header'));

  for (const lang of ['id', 'en']) {
    assert.notEqual(t(lang, 'alert.forArea', { area: 'X' }), 'alert.forArea');
    assert.notEqual(t(lang, 'alert.source', { source: 'NWS' }), 'alert.source');
    assert.notEqual(t(lang, 'alert.instruction', { text: 'x' }), 'alert.instruction');
    assert.notEqual(t(lang, 'tts.alertUntil', { time: '10:00' }), 'tts.alertUntil');
  }
});

test('the place picker is a real list, not only the focus-bound dropdown', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="place-choices"'));
  assert.ok(html.includes('id="place-choices-list"'));

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('function renderPlaceChoices'), 'the picker renders items');
  assert.ok(app.includes('panel.hidden = false'), 'the picker is explicitly shown');
  assert.ok(app.includes('renderPlaceChoices(results, typed)'), 'an ambiguous query opens the picker');
  assert.ok(app.includes('function hidePlaceChoices'), 'the picker can be closed');
  assert.ok(app.includes('choosePlace(place)'), 'clicking an item applies it');

  const css = await readFile(new URL('../css/setup.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.place-choices'));
  assert.ok(css.includes('.place-choice-name'));
});

test('Enter in the location field never starts the broadcast', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const startTag = html.match(/<button[^>]*id="start-btn"[^>]*>/)[0];
  assert.ok(startTag.includes('type="button"'), 'the start button is not a submit button');

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("$('setup-form').addEventListener('submit', (event) => event.preventDefault())"),
    'implicit form submission is blocked');
  assert.match(app, /\$\('start-btn'\)\.addEventListener\('click', \(\) => \{[\s\S]{0,200}onStart\(\);/,
    'the broadcast starts from an explicit click (and unlocks audio first)');
  assert.ok(app.includes('async function pickFromInput'), 'Enter resolves the typed place');
  assert.equal(app.includes("addEventListener('submit', onStart)"), false,
    'submitting no longer starts the show');
});

test('the broadcast keeps the map, regional, almanac and air pages', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.equal(/segments\s*=\s*segments\.filter\(\s*\(segment\)\s*=>\s*segment\.id\s*!==\s*'airQuality'/.test(app), false,
    'the air page is not dropped when the service is down');
  assert.equal(/segments\s*=\s*segments\.filter\(\s*\(segment\)\s*=>\s*segment\.id\s*!==\s*'regional'/.test(app), false,
    'the regional page is not dropped when the map service is down');
  assert.ok(app.includes('async function buildRegional'), 'regional data is wrapped in a guard');
  assert.ok(app.includes("console.warn('[IntelliStar] regional data unavailable'"), 'a failure is reported, not thrown');

  const regional = await readFile(new URL('../js/regional.js', import.meta.url), 'utf8');
  assert.ok(regional.includes('regional-fallback'), 'the map page has its own fallback');
});

test('CAP alerts from the Filtered Alert Hub are a supported source', async () => {
  const api = await readFile(new URL('../js/api.js', import.meta.url), 'utf8');
  assert.ok(api.includes('params.cc = String(countryCode).toUpperCase()'),
    'the country code travels with the alert request');

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("fetchAlerts(place.lat, place.lon, place.countryCode || '')"));

  const upstream = await readFile(new URL('../../intellistar/upstream.py', import.meta.url), 'utf8');
  assert.ok(upstream.includes('ALERT_HUB_RSS'));
  assert.ok(upstream.includes('parse_cap_alert'));
  assert.ok(upstream.includes('def alert_hub_alerts'));
});

test('the alert banner carries the location CAP product on air', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="alert-message"'));
  assert.ok(html.includes('id="start-summary"'), 'the city is spelled out above the button');

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('export function showAlertBanner'));
  // The banner and the attention signal share the same alert-page branch.
  assert.match(app, /if \(segment\.id === 'singleAlert' \|\| segment\.id === 'multipleAlerts'\) \{\s*showAlertBanner\(\);/);

  const css = await readFile(new URL('../css/settings.css', import.meta.url), 'utf8');
  assert.ok(/#alert-message\{[^}]*border-left/.test(css), 'the banner looks like an EAS bar');

  const setup = await readFile(new URL('../css/setup.css', import.meta.url), 'utf8');
  assert.ok(/\.place-choices\s*\{[^}]*position:\s*absolute/.test(setup),
    'the picker is anchored to the search box');
  assert.ok(setup.includes('.start-summary'));
});

test('the alert pages behave like every other page', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const single = html.match(/<div id="single-alert-page"[^>]*>/)[0];
  assert.ok(single.includes('regular-page-container'), 'the alert page shares the page transform');
  assert.equal(single.includes('top: 101%'), false);

  const css = await readFile(new URL('../css/alert.css', import.meta.url), 'utf8');
  assert.equal(/top:\s*101%/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), false,
    'the old off-panel hack is gone');
  assert.ok(css.includes('.alert-empty'), 'an empty alert page still says something');
  assert.ok(/\.alert-content \.narrative-text/.test(css), 'long alert copy stays inside the panel');

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("'alert.none'"), 'the empty state is localised');
});

test('the start screen offers three visuals, each scoped to its own body class', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="visual-control"'), 'the picker is on the landing page');
  for (const value of ['classic', 'xd', 'gen1']) {
    assert.ok(html.includes(`data-value="${value}"`), `${value} option`);
  }
  assert.ok(/href="css\/xd\.css(\?[^"]*)?"/.test(html));
  assert.ok(/href="css\/gen1\.css(\?[^"]*)?"/.test(html));

  // Stylesheets and scripts carry the build tag, so a cached copy from an
  // older build can never be mixed with fresh markup and mimic a layout bug.
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.ok(html.includes(`?v=${pkg.version}`), 'assets are tagged with the build version');
  assert.ok(!/href="css\/[a-z0-9-]+\.css"/.test(html), 'no stylesheet is linked without the tag');

  const setup = await readFile(new URL('../css/setup.css', import.meta.url), 'utf8');
  assert.ok(setup.includes('.visual-picker'), 'the picker styling lives with the setup screen');
  assert.ok(/\.visual-picker\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit/.test(setup),
    'three cards wrap instead of squeezing');

  for (const [file, klass, probe] of [
    ['../css/xd.css', 'body.visual-xd', 'body.visual-xd #content-container'],
    ['../css/gen1.css', 'body.visual-gen1', 'body.visual-gen1 #content-container'],
  ]) {
    const css = await readFile(new URL(file, import.meta.url), 'utf8');
    assert.ok(css.includes(probe), `${file} restyles the panel`);
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, `${file}: balanced braces`);
    // Every rule that changes the broadcast must be scoped to the body class.
    const unscoped = css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('}')
      .map((chunk) => chunk.split('{')[0].trim())
      .filter((selector) => selector && !selector.startsWith('@'))
      .filter((selector) => !selector.split(',').some((part) => part.includes(klass.slice(5))));
    assert.deepEqual(unscoped, [], `${file} unscoped rules: ${unscoped.join(' | ')}`);
  }

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("const VISUALS = ['classic', 'xd', 'gen1']"));
  assert.ok(app.includes("VISUALS.includes(saved.visual) ? saved.visual : 'classic'"));
  assert.ok(app.includes("document.body.classList.toggle('visual-gen1', visual === 'gen1')"));
  assert.ok(app.includes("document.body.classList.toggle('visual-xd', visual === 'xd')"));
  assert.ok(app.includes("visual: state.visual"));

  for (const lang of ['id', 'en']) {
    assert.notEqual(t(lang, 'visual.classic'), 'visual.classic');
    assert.notEqual(t(lang, 'visual.xd'), 'visual.xd');
    assert.notEqual(t(lang, 'visual.gen1'), 'visual.gen1');
    assert.notEqual(t(lang, 'setup.visual'), 'setup.visual');
  }
});

test('the Generation 1 skin uses the reference artwork it ships with', async () => {
  const cssPath = new URL('../css/gen1.css', import.meta.url);
  const css = await readFile(cssPath, 'utf8');
  const urls = [...css.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(urls.length >= 8, `gen1.css references the artwork (${urls.length} refs)`);

  for (const ref of new Set(urls)) {
    const file = new URL(ref, cssPath);
    const bytes = await readFile(file).catch(() => null);
    assert.ok(bytes && bytes.length > 0, `${ref} exists and is not empty`);
    // A 0-byte file or an HTML fallback would still "exist": check the magic
    // bytes so a missing render or a 404 page cannot pass as artwork.
    const isPng = bytes.subarray(1, 4).toString() === 'PNG';
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    assert.ok(isPng || isJpeg, `${ref} is a real image`);
  }

  // The imported art is GPL-3.0, the code is MIT: both licences must ship.
  const assetLicense = await readFile(new URL('../images/gen1/LICENSE', import.meta.url), 'utf8');
  assert.ok(assetLicense.includes('GNU GENERAL PUBLIC LICENSE'), 'asset licence shipped');
  const credits = await readFile(new URL('../images/gen1/README.md', import.meta.url), 'utf8');
  assert.ok(credits.includes('GPL'), 'asset credits name the licence');
  assert.ok(credits.includes('MistWeatherMedia/intellistar-1'), 'asset credits name the source');

  // The reference frame has a place-name band, a NOW tab and clock/temperature
  // plates; they must live in the page and stay hidden for the other skins.
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of ['city-strip', 'city-strip-name', 'ldl-now', 'ldl-city', 'ldl-time', 'ldl-temp', 'ldl-brand', 'gen1-logo']) {
    assert.ok(html.includes(`id="${id}"`), `#${id} exists`);
  }
  const crawl = await readFile(new URL('../css/crawl.css', import.meta.url), 'utf8');
  assert.ok(crawl.includes('#city-strip {'), 'the new nodes default to hidden');
  const appSource = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(appSource.includes('updateGen1Labels'), 'the skin labels are filled from state');

  // The bulletin box art is a pale sky scene with a red cap, not a dark plate:
  // light copy was invisible on it (the first screenshot of this page looked
  // like empty sky), so the copy is dark navy and the box starts below the
  // place-name band instead of under it.
  assert.ok(
    /body\.visual-gen1 \.alert-content \.narrative-text \{[^}]*color: #0e2338/.test(css),
    'alert copy is dark on the pale bulletin box',
  );
  assert.ok(
    /body\.visual-gen1 \.alert-content \{[^}]*padding-top: 30px/.test(css),
    'the bulletin clears the place-name band',
  );
});


test('a stored pre-version-2 flavour cannot keep hiding whole sections', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  // The flavour migration is pinned to version 2; later versions migrate other
  // settings and must not keep resetting the flavour.
  assert.ok(/const SETTINGS_VERSION = \d+/.test(app));
  assert.ok(app.includes('if ((saved.v || 1) < 2) state.flavor = \'auto\''));
  assert.ok(app.includes('v: SETTINGS_VERSION,'), { message: 'the version is written back' });

  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="flavor-pages"'), 'the setup lists the pages of the flavour');
  assert.ok(app.includes('function updateFlavorPreview'));
});

test('server voices map onto the player shape', () => {
  const neural = fromServerVoice({
    id: 'su-ID-TutiNeural',
    label: 'Tuti · Sunda',
    locale: 'su-ID',
    language: 'id',
    group: 'id',
    provider: 'edge',
  });
  assert.equal(neural.cloud, true, 'a neural voice needs the server proxy');
  assert.equal(neural.eas, false);
  assert.equal(neural.tl, null, 'it is not played through translate_tts');
  assert.equal(neural.fallbackTl, 'su', 'the fallback stays in the same language');
  assert.equal(neural.lang, 'id');
  assert.equal(neural.group, 'id');

  const eas = fromServerVoice({ id: 'james', provider: 'eas', locale: 'en-US', language: 'en' });
  assert.equal(eas.cloud, true);
  assert.equal(eas.eas, true, 'EAS can also be called straight from the browser');

  const google = fromServerVoice({ id: 'ja-JP', provider: 'google', locale: 'ja-JP', language: 'ja' });
  assert.equal(google.cloud, false);
  assert.equal(google.tl, 'ja-JP');
  assert.equal(google.fallbackTl, 'ja');
});

test('the catalogue grows with the server and tolerates a missing endpoint', async () => {
  const originalFetch = globalThis.fetch;

  try {
    // A static host has no /api/tts/voices: the bundled catalogue stays whole.
    globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
    resetVoices();
    const before = ttsVoiceList().map((voice) => voice.id);
    assert.ok(before.length > 40, 'the menu is not cut down to a handful');
    await loadVoices();
    assert.deepEqual(ttsVoiceList().map((voice) => voice.id), before, 'a 404 changes nothing');

    globalThis.fetch = async (input) => {
      assert.ok(String(input).includes('api/tts/voices'));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          voices: [
            { id: 'id-ID-GadisNeural', label: 'Gadis', locale: 'id-ID', language: 'id', group: 'id', provider: 'edge' },
            { id: 'en-US-AriaNeural', label: 'Aria', locale: 'en-US', language: 'en', group: 'en', provider: 'edge' },
          ],
        }),
      };
    };
    const list = await loadVoices();
    const ids = list.map((voice) => voice.id);
    assert.deepEqual(ids, ['off', 'id-ID-GadisNeural', 'en-US-AriaNeural'], 'the server list wins, off first');
    assert.equal(voiceById('id-ID-GadisNeural').label, 'Gadis');
    assert.equal(voiceById('nope').id, 'off', 'an unknown saved voice falls back to off');
    assert.equal(voiceById('id').id, 'off', 'the server list replaces the bundled one');
  } finally {
    globalThis.fetch = originalFetch;
    resetVoices();
  }

  assert.ok(ttsVoiceList().length > 40, 'the catalogue is restored');
});

test('a cloud voice is enabled and takes a whole page per request', () => {
  setVoices([
    fromServerVoice({ id: 'id-ID-GadisNeural', provider: 'edge', locale: 'id-ID', language: 'id' }),
  ]);
  try {
    const neural = voiceById('id-ID-GadisNeural');
    const speech = new Speech();
    speech.setVoice('id-ID-GadisNeural');
    assert.equal(speech.enabled, true, 'a voice without tl still narrates');

    assert.equal(chunkLimitFor(neural), CLOUD_CHUNK_LIMIT);
    assert.equal(chunkLimitFor(voiceById('off')), 170, 'off keeps the small chunk size');
    const page = 'Scattered thunderstorms this afternoon with a high near eighty. '.repeat(9);
    assert.ok(chunkText(page, chunkLimitFor(neural)).length < chunkText(page, 170).length);

    speech.setVoice('off');
    assert.equal(speech.enabled, false);
  } finally {
    resetVoices();
  }
});

test('a neural voice is rendered by the proxy with its own id', async () => {
  resetEasProxyProbe();
  setVoices([
    fromServerVoice({ id: 'id-ID-GadisNeural', provider: 'edge', locale: 'id-ID', language: 'id' }),
  ]);
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'audio/mpeg' },
      blob: async () => new Blob([new Uint8Array([73, 68, 51])], { type: 'audio/mpeg' }),
    };
  };
  try {
    const url = await cloudAudioUrl('Halo Palembang.', voiceById('id-ID-GadisNeural'));
    assert.ok(url.startsWith('blob:'));
    assert.equal(calls.length, 1, 'the neural voice needs no browser-side fallback request');
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.voice, 'id-ID-GadisNeural', 'the chosen voice travels to the server');
    assert.equal(body.text, 'Halo Palembang.');
  } finally {
    globalThis.fetch = originalFetch;
    resetVoices();
  }
});


/* ------------------------------------------------------------------ *
 * Hourly strip
 * ------------------------------------------------------------------ */

test('the hourly strip turns the hourly series into 12 on-air cells', () => {
  const cells = buildHourly(fixture, { lang: 'en', units: 'metric', count: 12 });
  assert.equal(cells.length, 12, 'a full strip when the series allows it');
  for (const cell of cells) {
    assert.match(cell.label, /^\d{1,2} (AM|PM)$/, `english hours read "2 PM", got ${cell.label}`);
    assert.ok(cell.icon, 'every cell carries a condition icon');
    assert.equal(typeof cell.temp, 'string');
    assert.ok(cell.pop >= 0 && cell.pop <= 100, `pop is a percentage, got ${cell.pop}`);
  }
  // Starting at "now" and moving forward one hour at a time.
  const hours = cells.map((c) => c.time);
  assert.deepEqual([...hours].sort(), cells.map((c) => c.time), 'chronological');
  const deltas = cells.slice(1).map((c, i) => Date.parse(c.time) - Date.parse(cells[i].time));
  assert.ok(deltas.every((d) => d === 3600000), 'one hour apart');
});

test('the hourly strip keeps the day/night icon of each hour', () => {
  // The fixture predates the is_day field, so state it explicitly here: two
  // hours of night, two of day.
  const payload = {
    hourly: {
      time: ['2024-05-01T22:00', '2024-05-01T23:00', '2024-05-02T06:00', '2024-05-02T07:00'],
      weather_code: [1, 1, 1, 1],
      temperature_2m: [22, 21, 19, 20],
      is_day: [0, 0, 1, 1],
    },
  };
  const cells = buildHourly(payload, { lang: 'en', units: 'metric', count: 4, start: 0 });
  assert.equal(cells.length, 4);
  assert.deepEqual(cells.map((c) => c.isDay), [false, false, true, true]);
  // Night icons are the `nt_` set: the same code reads differently after dark.
  for (const cell of cells.filter((c) => !c.isDay)) {
    assert.match(cell.icon, /^nt_/, `${cell.hour}:00 should use a night icon, got ${cell.icon}`);
  }
  for (const cell of cells.filter((c) => c.isDay)) {
    assert.doesNotMatch(cell.icon, /^nt_/, `${cell.hour}:00 should use a day icon`);
  }

  // Without the field the strip still renders, treating the hour as daytime.
  const legacy = buildHourly({ hourly: { time: ['2024-05-01T22:00'], weather_code: [1] } }, { count: 1, start: 0 });
  assert.equal(legacy[0].isDay, true);
});

test('hours are written the way each market writes them', () => {
  assert.equal(hourLabel(14, 'en'), '2 PM');
  assert.equal(hourLabel(0, 'en'), '12 AM');
  assert.equal(hourLabel(12, 'en'), '12 PM');
  assert.equal(hourLabel(14, 'id'), '14');
  assert.equal(hourLabel(3, 'id'), '03');
});

test('a short series fills what it has instead of inventing hours', () => {
  const thin = { hourly: { time: fixture.hourly.time.slice(0, 2), temperature_2m: [1, 2], weather_code: [1, 1] } };
  const cells = buildHourly(thin, { lang: 'en', count: 12 });
  assert.equal(cells.length, 2);
  assert.equal(buildHourly({}, {}).length, 0, 'no series, no cells');
});
