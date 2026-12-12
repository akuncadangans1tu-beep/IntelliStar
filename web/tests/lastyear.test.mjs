import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  aYearAgo,
  buildLastYear,
  formatPrecipitation,
  longDate,
} from '../js/weather.js';
import { buildArchiveUrl, ARCHIVE_FIELDS } from '../js/api.js';
import { buildSegments, SEGMENTS } from '../js/flavors.js';

const ARCHIVE = {
  daily: {
    time: ['2025-12-11'],
    weather_code: [61],
    temperature_2m_max: [28.4],
    temperature_2m_min: [23.1],
    precipitation_sum: [12.6],
  },
};

test('"a year ago" is the same calendar day, not 365 days earlier', () => {
  assert.equal(aYearAgo(new Date(2026, 11, 11)), '2025-12-11');
  assert.equal(aYearAgo(new Date(2027, 0, 1)), '2026-01-01');
  // 29 February has no twin: it borrows the last day of the month.
  assert.equal(aYearAgo(new Date(2028, 1, 29)), '2027-02-28');
  assert.equal(aYearAgo(new Date(2025, 1, 28)), '2024-02-28');
});

test('a date is written the way each language reads it', () => {
  assert.equal(longDate('2025-12-11', 'id'), '11 Desember 2025');
  assert.equal(longDate('2025-12-11', 'en'), '11 December 2025');
  assert.equal(longDate('nonsense', 'en'), 'nonsense');
});

test('the year-old page reports high, low, rain and the condition', () => {
  const model = buildLastYear(ARCHIVE, { lang: 'en', units: 'metric' });
  assert.equal(model.available, true);
  assert.equal(model.date, '2025-12-11');
  assert.equal(model.label, '11 December 2025');
  assert.equal(model.high, '28°');
  assert.equal(model.low, '23°');
  assert.equal(model.precip, '13 mm');
  assert.equal(model.text, 'Light Rain');
  assert.ok(['rain', 'chancerain', 'showers'].includes(model.icon), model.icon);
});

test('imperial units convert instead of relabelling', () => {
  const model = buildLastYear(ARCHIVE, { lang: 'en', units: 'imperial' });
  assert.equal(model.high, '83°');
  assert.equal(model.low, '74°');
  assert.equal(model.precip, '0.5 in');
});

test('precipitation is written the way the show writes it', () => {
  assert.equal(formatPrecipitation(0.4, 'metric', 'id'), '0.4 mm');
  assert.equal(formatPrecipitation(12.6, 'metric', 'id'), '13 mm');
  assert.equal(formatPrecipitation(2.54, 'imperial', 'en'), '0.1 in');
  assert.equal(formatPrecipitation(0.5, 'imperial', 'en'), '0.02 in');
  assert.equal(formatPrecipitation(25.4, 'imperial', 'en'), '1.0 in');
  assert.equal(formatPrecipitation(NaN, 'metric', 'id'), '--');
});

test('an empty archive is reported, never shown as zero', () => {
  const model = buildLastYear({}, { lang: 'id' });
  assert.equal(model.available, false);
  assert.equal(model.high, '--');
  assert.equal(model.low, '--');
  assert.equal(model.text, '');
});

test('the archive request asks for one day and nothing else', () => {
  const url = new URL(buildArchiveUrl(-2.9909, 104.7566, '2025-12-11'));
  assert.equal(url.hostname, 'archive-api.open-meteo.com');
  assert.equal(url.searchParams.get('start_date'), '2025-12-11');
  assert.equal(url.searchParams.get('end_date'), '2025-12-11');
  assert.equal(url.searchParams.get('latitude'), '-2.9909');
  assert.equal(url.searchParams.get('timezone'), 'auto');
  assert.equal(url.searchParams.get('daily'), ARCHIVE_FIELDS.join(','));
  assert.equal(url.searchParams.has('hourly'), false);
});

test('the page is part of every flavour, right after the hourly strip', () => {
  assert.equal(SEGMENTS.lastYear.page, 'last-year-page');
  assert.equal(SEGMENTS.lastYear.label, 'timeline.lastYear');
  for (const flavor of ['auto', 'full', 'compact', 'storm']) {
    const ids = buildSegments(flavor, { alerts: 1, isDay: true }).map((s) => s.id);
    assert.ok(ids.includes('lastYear'), `${flavor} airs the year-old page`);
    assert.ok(ids.indexOf('lastYear') > ids.indexOf('hourly'), `${flavor}: after the hourly strip`);
  }
});

test('the page has a home in the markup and a card that cannot spill', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="last-year-page"'));
  for (const id of ['last-year-date', 'last-year-condition', 'last-year-icon', 'last-year-high', 'last-year-low', 'last-year-precip']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.ok(html.includes('css/lastyear.css'));

  const css = await readFile(new URL('../css/lastyear.css', import.meta.url), 'utf8');
  assert.ok(css.includes('grid-template-columns: repeat(3, 1fr)'));
  assert.ok(css.includes('overflow-wrap: anywhere'), 'long condition names wrap');

  const i18n = await readFile(new URL('../js/i18n.js', import.meta.url), 'utf8');
  for (const key of ['page.lastYear', 'lastYear.high', 'lastYear.low', 'lastYear.precip', 'lastYear.unavailable', 'timeline.lastYear']) {
    assert.equal(i18n.split(`'${key}'`).length - 1, 2, `${key} in both languages`);
  }
});

test('the app fetches the year-old day without holding up the show', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('loadLastYear(place, demo)'));
  assert.ok(app.includes('await fetchArchiveRaw(place.lat, place.lon, date)'));
  // Best effort: a failure leaves the page saying it has nothing.
  assert.ok(app.includes('if (!raw) return null;'));
  assert.ok(app.includes('renderLastYear();'));
  assert.ok(app.includes("page.classList.toggle('last-year-empty', empty)"));
  assert.ok(app.includes("t(state.lang, 'lastYear.unavailable')"));
});
