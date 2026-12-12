import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { toQuery, fromQuery, readPlace, shareLink, SHARE_WORDS } from '../js/share.js';
import { snapshotName } from '../js/snapshot.js';

const PLACE = {
  name: 'Palembang',
  lat: -2.9909,
  lon: 104.7566,
  region: 'South Sumatra',
  country: 'Indonesia',
  countryCode: 'ID',
};

test('a share link carries the place and the choices that matter', () => {
  const query = toQuery(
    { lang: 'en', units: 'imperial', visual: 'gen1', flavor: 'compact', duration: '90', tts: 'james', music: false },
    PLACE,
  );
  const params = new URLSearchParams(query);
  assert.equal(params.get('lat'), '-2.991');
  assert.equal(params.get('lon'), '104.757');
  assert.equal(params.get('name'), 'Palembang');
  assert.equal(params.get('countryCode'), 'ID');
  assert.equal(params.get('lang'), 'en');
  assert.equal(params.get('visual'), 'gen1');
  assert.equal(params.get('duration'), '90');
  assert.equal(params.get('tts'), 'james');
  // Music is off, so the link says nothing about it.
  assert.equal(params.has('music'), false);
});

test('switches are only written when they are on', () => {
  const params = new URLSearchParams(toQuery({ music: true, forceAlert: true, start: true }, PLACE));
  assert.equal(params.get('music'), '1');
  assert.equal(params.get('alert'), '1');
  assert.equal(params.get('start'), '1');
  assert.equal(params.has('demo'), false);
});

test('a link survives the round trip: setup → URL → setup', () => {
  const state = {
    lang: 'en',
    units: 'imperial',
    visual: 'xd',
    flavor: 'full',
    duration: '120',
    tts: 'off',
    music: true,
    forceDemo: true,
    forceAlert: true,
  };
  const { place, options } = fromQuery('?' + toQuery(state, PLACE));
  // A link rounds the coordinate to about a hundred metres: close enough for a
  // forecast, short enough to read out loud.
  assert.equal(place.name, PLACE.name);
  assert.equal(place.countryCode, PLACE.countryCode);
  assert.equal(place.region, PLACE.region);
  assert.ok(Math.abs(place.lat - PLACE.lat) < 0.001);
  assert.ok(Math.abs(place.lon - PLACE.lon) < 0.001);
  assert.equal(options.lang, 'en');
  assert.equal(options.units, 'imperial');
  assert.equal(options.visual, 'xd');
  assert.equal(options.flavor, 'full');
  assert.equal(options.duration, 120);
  assert.equal(options.tts, 'off');
  assert.equal(options.music, true);
  assert.equal(options.forceDemo, true);
  assert.equal(options.forceAlert, true);
});

test('an empty URL changes nothing', () => {
  const { place, options } = fromQuery('');
  assert.equal(place, null);
  assert.deepEqual(options, {});
});

test('a broken coordinate is refused, not guessed', () => {
  assert.equal(readPlace(new URLSearchParams('lat=abc&lon=104')), null);
  assert.equal(readPlace(new URLSearchParams('lat=95&lon=10')), null);
  assert.equal(readPlace(new URLSearchParams('lon=104')), null);
  assert.ok(readPlace(new URLSearchParams('lat=0&lon=0&name=Null')));
});

test('only the words the reader understands are read', () => {
  const { options } = fromQuery('?duration=seven&lang=&unknown=1');
  assert.deepEqual(options, {});
});

test('the link is absolute and keeps a base path', () => {
  const url = shareLink({ lang: 'id', visual: 'classic' }, PLACE, 'https://example.test/broadcast/index.html?old=1#hash');
  assert.ok(url.startsWith('https://example.test/broadcast/index.html?'));
  assert.equal(url.includes('#'), false);
  assert.equal(url.includes('old=1'), false);
  assert.ok(url.includes('name=Palembang'));
});

test('every documented word has a writer or a reader', () => {
  const query = toQuery(
    { lang: 'id', units: 'metric', visual: 'gen1', flavor: 'auto', duration: 'auto', tts: 'id', music: true, forceDemo: true, forceAlert: true, start: true },
    PLACE,
  );
  const written = [...new URLSearchParams(query).keys()];
  for (const key of written) assert.ok(SHARE_WORDS.includes(key), `${key} is not a share word`);
});

test('saved pictures are named after the place and the minute', () => {
  const name = snapshotName('Santa Bárbara', new Date(2024, 4, 1, 22, 15, 7));
  assert.equal(name, 'Santa-Barbara-2024-05-01-221507.png');
  assert.equal(snapshotName('', new Date(2024, 0, 2, 3, 4, 5)), 'intellistar-2024-01-02-030405.png');
  assert.equal(snapshotName('///').startsWith('intellistar-'), true);
});

test('the two buttons exist, both languages label them, and the app wires them', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="shot-btn"'));
  assert.ok(html.includes('id="share-btn"'));
  assert.ok(html.includes('css/studio.css'));

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("import { captureFrame, snapshotName } from './snapshot.js'"));
  assert.ok(app.includes("import { shareLink, toQuery, fromQuery } from './share.js'"));
  assert.ok(app.includes("$('shot-btn')?.addEventListener('click', saveScreenshot)"));
  assert.ok(app.includes("$('share-btn')?.addEventListener('click', copyShareLink)"));
  assert.ok(app.includes('const shared = fromQuery(location.search)'), 'links are read on load');

  const i18n = await readFile(new URL('../js/i18n.js', import.meta.url), 'utf8');
  for (const key of ['studio.shot', 'studio.share', 'studio.saved', 'studio.failed', 'studio.copied', 'studio.copyTitle', 'studio.noPlace']) {
    assert.ok(i18n.includes(`'${key}'`), `${key} is missing`);
  }
});

test('the picture is drawn as 1920×1080 and does not drag the controls along', async () => {
  const source = await readFile(new URL('../js/snapshot.js', import.meta.url), 'utf8');
  assert.ok(source.includes('width = 1920, height = 1080'));
  assert.ok(source.includes('foreignObject'), 'markup is rasterised through SVG');
  assert.ok(source.includes("canvas.toBlob"), 'the result is an image file');
  assert.ok(source.includes("doc.getElementById('render-frame')"), 'only the frame is captured');

  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const call = app.slice(app.indexOf('async function saveScreenshot'));
  assert.ok(call.slice(0, 1600).includes('captureFrame({ width: 1920, height: 1080 })'));
});
