/**
 * Preview switches: demo mode and alert mode.
 *
 * Two states of the emulator used to be unreachable from the settings screen:
 * the sample-data broadcast (only seen when the network failed) and the alert
 * pages / EAS bar (only seen when the place really was under a warning). Both
 * are now chosen from the console. These checks pin down the switch wiring, the
 * bilingual labels, and the shape of the injected sample alert, without a
 * browser.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { sampleAlert } from '../js/demo.js';
import { sortAlerts, eventCode, severityRank, sameHeader } from '../js/alerts.js';

const HTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const ALERT_CSS = await readFile(new URL('../css/alert.css', import.meta.url), 'utf8');
const GEN1_CSS = await readFile(new URL('../css/gen1.css', import.meta.url), 'utf8');
const APP = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
const I18N = await readFile(new URL('../js/i18n.js', import.meta.url), 'utf8');

const PLACE = { name: 'Palembang', region: 'Sumatera Selatan', country: 'Indonesia' };

/* ------------------------------ markup ------------------------------ */

test('the settings screen carries both preview switches', () => {
  assert.match(HTML, /<input type="checkbox" id="demo-toggle"\s*\/>/);
  assert.match(HTML, /<input type="checkbox" id="alert-toggle"\s*\/>/);
  // A switch with no visible label is a switch nobody can find.
  assert.match(HTML, /id="demo-toggle"[\s\S]{0,200}data-i18n="setup\.demoMode"/);
  assert.match(HTML, /id="alert-toggle"[\s\S]{0,200}data-i18n="setup\.alertMode"/);
  assert.match(HTML, /data-i18n="setup\.previewHint"/);
});

test('both switches sit outside the collapsed advanced section', () => {
  // Inside <details> they only exist after expanding a disclosure — the
  // screenshot of the screen showed them missing, which is the whole bug.
  const start = HTML.indexOf('<details class="advanced">');
  const end = HTML.indexOf('</details>', start);
  assert.ok(start !== -1 && end > start);
  const advanced = HTML.slice(start, end);
  assert.doesNotMatch(advanced, /id="demo-toggle"/);
  assert.doesNotMatch(advanced, /id="alert-toggle"/);
});

test('both switches are labelled in Indonesian and English', () => {
  for (const key of ['setup.preview', 'setup.demoMode', 'setup.alertMode', 'setup.previewHint']) {
    const hits = I18N.match(new RegExp(`'${key.replace('.', '\\.')}'`, 'g')) || [];
    assert.equal(hits.length, 2, `${key} must exist once per language`);
  }
  // Feedback when a switch is flipped.
  for (const key of ['setup.demoOn', 'setup.demoOff', 'setup.alertOn', 'setup.alertOff']) {
    const hits = I18N.match(new RegExp(`'${key.replace('.', '\\.')}'`, 'g')) || [];
    assert.equal(hits.length, 2, `${key} must exist once per language`);
  }
  assert.doesNotMatch(HTML, /data-i18n="setup\.(demoMode|alertMode|previewHint)"[^>]*>\s*<\/p>/);
});

/* ------------------------------ wiring ------------------------------ */

test('the switches persist in settings and restore on load', () => {
  assert.match(APP, /forceDemo:\s*state\.forceDemo,\s*forceAlert:\s*state\.forceAlert,/);
  assert.match(APP, /state\.forceDemo = saved\.forceDemo === true;/);
  assert.match(APP, /state\.forceAlert = saved\.forceAlert === true;/);
  assert.match(APP, /\$\('demo-toggle'\)\.checked = state\.forceDemo;/);
  assert.match(APP, /\$\('alert-toggle'\)\.checked = state\.forceAlert;/);
});

test('flipping a switch saves the setting and says what happens next', () => {
  for (const [id, field] of [['demo-toggle', 'forceDemo'], ['alert-toggle', 'forceAlert']]) {
    const re = new RegExp(`\\$\\('${id}'\\)\\.addEventListener\\('change'[\\s\\S]{0,700}?\\}\\);`);
    const match = APP.match(re);
    assert.ok(match, `${id} needs a change handler`);
    assert.match(match[0], new RegExp(`state\\.${field} = event\\.target\\.checked;`));
    assert.match(match[0], /saveSettings\(\);/);
    assert.match(match[0], /toast\(/);
  }
});

test('demo mode skips the network instead of only relabelling live data', () => {
  assert.match(APP, /state\.forceDemo \? null : await fetchForecastRaw\(/);
  assert.match(APP, /let demo = state\.forceDemo;/);
});

test('alert mode replaces the real alert list with the sample one', () => {
  assert.match(APP, /import \{ generateDemoForecast, sampleAlert \} from '\.\/demo\.js';/);
  // The fetched list is kept, then swapped for the sample (and back).
  assert.match(APP, /state\.realAlerts = sortAlerts\(alerts\);/);
  assert.match(APP, /state\.alerts = state\.forceAlert[\s\S]{0,200}?sampleAlert\(place, \{ lang: state\.lang \}\)/);
  assert.match(APP, /function applyAlertPreview\(\)[\s\S]{0,300}?sampleAlert\(state\.place, \{ lang: state\.lang \}\)/);
});

/* --------------------------- sample alert --------------------------- */

test('the sample alert has the same shape as a real one', () => {
  const alert = sampleAlert(PLACE, { lang: 'id' });
  const required = [
    'id', 'event', 'headline', 'description', 'instruction', 'severity', 'certainty',
    'urgency', 'area', 'onset', 'ends', 'expires', 'sender', 'source', 'url',
    'easCode', 'distanceKm', 'sameCodes',
  ];
  for (const key of required) assert.ok(key in alert, `missing ${key}`);
  assert.equal(severityRank(alert), 3, 'a Severe sample must rank like a Severe warning');
  assert.equal(alert.certainty, 'Likely');
  assert.equal(alert.urgency, 'Expected');
  assert.ok(alert.area.includes('Palembang'));
  assert.ok(Date.parse(alert.ends) > Date.parse(alert.onset), 'the warning must still be active');
  assert.equal(alert.easCode, 'SVR');
  // It has to survive the sorting the show applies to real alerts.
  assert.deepEqual(sortAlerts([alert]).map((a) => a.id), [alert.id]);
  assert.equal(eventCode(alert.event), 'SVR');
});

test('the sample alert is labelled as a sample in both languages', () => {
  const id = sampleAlert(PLACE, { lang: 'id' });
  const en = sampleAlert(PLACE, { lang: 'en' });
  // The EAS code and the icon come from the canonical event name, so the sample
  // marker lives in the headline instead of renaming the event.
  assert.equal(id.event, 'Severe Thunderstorm Warning');
  assert.match(id.headline, /CONTOH/);
  assert.match(id.headline, /bukan peringata?n nyata/i);
  assert.match(en.headline, /SAMPLE/);
  assert.match(en.headline, /not a real warning/i);
  // The EAS bar prints the sender, so it must not read like a real agency.
  assert.doesNotMatch(id.sender, /BMKG|NWS|NOAA/);
  // The generated SAME header must not borrow a real office's callsign.
  assert.equal(id.callsign, 'SAMPLE01');
  assert.match(sameHeader(id), /-SAMPLE01-$/);
  assert.doesNotMatch(sameHeader(id), /\/NWS-/);
  assert.doesNotMatch(en.sender, /BMKG|NWS|NOAA/);
  assert.equal(id.source, 'CONTOH');
  assert.equal(en.source, 'SAMPLE');
  assert.equal(id.sample, true);
});

test('a place with no region still gets a named sample area', () => {
  const alert = sampleAlert({ name: 'Palembang' }, { lang: 'id' });
  assert.equal(alert.area, 'Palembang');
  const bare = sampleAlert({}, { lang: 'en' });
  assert.equal(bare.area, 'Sample area');
});

/* ---------------------------- alert page ---------------------------- */

test('alert copy is split into blocks that can be clamped', () => {
  // Long bulletins used to be cut mid-line at the panel edge, which reads as a
  // broken page rather than a shortened one.
  assert.match(APP, /class="alert-headline"/);
  assert.match(APP, /class="alert-instruction"/);
  assert.match(APP, /class="alert-description"/);
  for (const cls of ['alert-headline', 'alert-instruction', 'alert-description']) {
    assert.match(ALERT_CSS, new RegExp(`\\.${cls}[^{]*\\{[^}]*-webkit-line-clamp`), `${cls} needs a clamp`);
  }
});

test('the Generation 1 bulletin is dark on its pale sky box and clears the city band', () => {
  // The box art is a light sky scene; the old light copy was invisible on it.
  const body = GEN1_CSS.slice(GEN1_CSS.indexOf('body.visual-gen1 .alert-content .narrative-text'));
  assert.match(body.slice(0, 200), /color: #0e2338/);
  assert.doesNotMatch(body.slice(0, 200), /#f2f6ff/);
  // The city band sits at 40–65px of the frame, so the bulletin starts below it.
  assert.match(GEN1_CSS, /body\.visual-gen1 \.alert-content \{[^}]*padding-top: 30px/);
});
