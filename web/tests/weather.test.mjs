import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
  buildViewModel,
  conditionIcon,
  conditionLines,
  conditionText,
  conditionSeverity,
  cToF,
  eveningCode,
  formatPressure,
  formatTemp,
  hpaToInHg,
  hourIndex,
  kmToMiles,
  kmhToMph,
  localTimeParts,
  weatherKind,
  windDirection,
} from '../js/weather.js';
import { generateDemoForecast } from '../js/demo.js';
import { buildForecastUrl, fetchAlerts, searchPlaces } from '../js/api.js';
import { applyScene } from '../js/scene.js';
import { t } from '../js/i18n.js';
import { QUICK_PLACES, searchLocalPlaces } from '../js/places.js';
import { buildSegments, flavorDuration, SEGMENTS } from '../js/flavors.js';
import { RADAR_NATIVE_MAX_ZOOM } from '../js/radar.js';
import { applyLiteClass, prefersLiteMode, radarQuality } from '../js/perf.js';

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
  assert.deepEqual(day.map((s) => s.id), ['current', 'radar', 'today', 'tonight', 'tomorrow', 'outlook']);
  assert.equal(day[0].product, 'Local_CurrentConditions');
  assert.equal(day[5].product, 'Local_7Day');
  assert.ok(flavorDuration(day) > 50000);

  const night = buildSegments('auto', { isDay: false, alerts: 0 });
  assert.deepEqual(night.map((s) => s.id), ['current', 'radar', 'tonight', 'tomorrow', 'tomorrowNight', 'outlook']);

  const compact = buildSegments('compact', {});
  assert.deepEqual(compact.map((s) => s.id), ['current', 'today', 'outlook']);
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
