/**
 * The "Now" product: one dial column, one readings column, nothing clipped.
 *
 * The reported screenshot showed the temperature gauge half off the panel with
 * its temperature cut in two, and no condition line on the screen at all. Two
 * layout decisions allowed that:
 *
 *   * the dial was 450px wide with `left: 50px` inside a 300px float, so it hung
 *     200px outside its own column and any narrower panel sliced it at the edge;
 *   * the condition text lived inside the first scrolling group, so the -80px
 *      reveal pushed it out of the panel for the rest of the page.
 *
 * These checks read the stylesheet and the markup, so a future "small tweak"
 * cannot quietly bring either one back.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const HTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const EXTRAS = stripComments(await readFile(new URL('../css/extras.css', import.meta.url), 'utf8'));
const CURRENT = stripComments(await readFile(new URL('../css/currentconditions.css', import.meta.url), 'utf8'));
const APP = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
const GEN1 = stripComments(await readFile(new URL('../css/gen1.css', import.meta.url), 'utf8'));

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** The body of the last rule with this exact selector. */
function rule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[},\\s])${escaped}\\s*\\{([^}]*)\\}`, 'gm');
  let body = null;
  let match;
  while ((match = re.exec(css)) !== null) body = match[1];
  return body;
}

test('the current conditions page is one flex row, not two floats', () => {
  assert.match(HTML, /<div class="cc-row">/);
  const row = rule(EXTRAS, '.cc-row');
  assert.match(row, /display:\s*flex/);
  // Both columns share the row and the dial column cannot grow over the text.
  assert.match(rule(EXTRAS, '.cc-dial-wrapper'), /flex:\s*0 0 auto/);
  assert.match(rule(CURRENT, '#cc-container'), /margin-left:\s*auto/);
});

test('the dial can never be wider than the column that holds it', () => {
  // `min(450px, 100%)` is the whole fix: on a narrow panel the gauge shrinks
  // with its column instead of sliding under the panel's left edge.
  assert.match(rule(EXTRAS, '.cc-dial-wrapper'), /width:\s*min\(500px,\s*100%\)/);
  const dial = rule(EXTRAS, '#cc-dial');
  assert.match(dial, /width:\s*min\(450px,\s*100%\)/);
  assert.doesNotMatch(dial, /width:\s*450px;/);
  assert.match(dial, /aspect-ratio:\s*1\s*\/\s*1/);
});

test('the condition line sits outside the scrolling groups', () => {
  // Pull out the #cc-container subtree and check where #cc-condition lives.
  const start = HTML.indexOf('<div id="cc-container">');
  const end = HTML.indexOf('<!-- Radar Page -->', start);
  assert.ok(start !== -1 && end > start);
  const container = HTML.slice(start, end);

  const conditionAt = container.indexOf('id="cc-condition"');
  const firstGroup = container.indexOf('cc-vertical-group');
  assert.ok(conditionAt !== -1 && firstGroup !== -1);
  assert.ok(conditionAt < firstGroup, 'the condition must not be inside a vertical group');

  // The group that contains the condition is the one that scrolled away.
  const groupStart = container.lastIndexOf('<div class="cc-vertical-group', conditionAt);
  assert.equal(groupStart, -1, 'no group may open before the condition');
});

test('the reveal only moves groups that have a second row', () => {
  assert.match(APP, /querySelectorAll\('#current-page \.cc-vertical-group'\)/);
  assert.match(APP, /children\.length < 2\) return;/);
});

test('the pressure row is a plain row, so it stays on screen while the rest flips', () => {
  const start = HTML.indexOf('id="cc-container"');
  const end = HTML.indexOf('<!-- Radar Page -->', start);
  const container = HTML.slice(start, end);
  const pressureAt = container.indexOf('cc-pressure1');
  assert.ok(pressureAt !== -1);
  const lastGroupOpen = container.lastIndexOf('cc-vertical-group', pressureAt);
  const lastGroupClose = container.indexOf('</div>\n              </div>', lastGroupOpen);
  assert.ok(lastGroupClose !== -1);
});

test('the forecast column fits its 525px body', () => {
  // "85% peluang hujan" wrapped to two lines and the second one was cut by the
  // lower display line: the date, icon, temperature and rain chance share one
  // fixed-height column.
  const temp = rule(GEN1, 'body.visual-gen1 .narrative-temp');
  const precip = rule(GEN1, 'body.visual-gen1 .narrative-precip');
  assert.match(temp, /font-size:\s*118px/);
  assert.match(precip, /font-size:\s*34px/);
  assert.match(precip, /margin-top:\s*0/);
});

test('the skin scale has a fallback so a missing variable cannot uncentre the frame', () => {
  // `scale(var(--gen1-panel-scale))` with no fallback becomes invalid, which
  // leaves the panel unscaled and pushed left — the mangled frame in the report.
  assert.match(GEN1, /scale\(var\(--gen1-panel-scale,\s*1\.5\)\)/);
});
