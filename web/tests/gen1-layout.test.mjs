/**
 * Generation 1 layout: a product box framed by sky, with the bar beneath it.
 *
 * The 1235×590 box used to be scaled 1.5× (1852×885) — 96% of the stage, running
 * into the lower display line — and the segment strip sat under the crawl where
 * the reference has nothing. Reported from a screenshot: "still too big". These
 * checks pin the geometry down without a browser: the arithmetic is done on the
 * numbers the stylesheet declares.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const GEN1 = await readFile(new URL('../css/gen1.css', import.meta.url), 'utf8').then(stripComments);
const OTHERS = await Promise.all(
  ['style.css', 'page.css', 'timeline.css', 'xd.css', 'crawl.css'].map((name) =>
    readFile(new URL(`../css/${name}`, import.meta.url), 'utf8').then(stripComments),
  ),
);

const STAGE = { width: 1920, height: 1080 };
const FRAME = { width: 1235, height: 590 };
const CONTENT_BOTTOM = 565; // 40px title + 525px product body

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** The declarations of one exact selector (last match wins, as in the cascade). */
function block(css, selector) {
  const re = new RegExp(`(?:^|[},\\s])${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm');
  let body = null;
  let match;
  const global = new RegExp(re.source, 'gm');
  while ((match = global.exec(css)) !== null) body = match[1];
  return body;
}

function value(body, property) {
  if (!body) return null;
  const hit = body.match(new RegExp(`(?:^|[;{\\s])${property}\\s*:\\s*([^;]+)`, 'm'));
  return hit ? hit[1].trim() : null;
}

function number(text) {
  const hit = String(text).match(/-?\d+(?:\.\d+)?/);
  return hit ? Number(hit[0]) : null;
}

/**
 * Evaluate a `calc()` written with the skin's own custom properties, e.g.
 * `calc(var(--gen1-top) + 590px * var(--gen1-panel-scale) + var(--gen1-gap))`.
 * Falls back to a plain number when the declaration is literal.
 */
function resolveLength(text, css) {
  const raw = String(text || '').trim();
  const vars = block(css, 'body.visual-gen1') || '';
  const expr = raw.startsWith('calc(') ? raw.slice(5, -1) : raw;
  let ok = true;
  const value_ = expr.replace(/var\(\s*(--[\w-]+)\s*\)/g, (_, name) => {
    const declared = value(vars, name);
    const n = number(declared);
    if (n === null) { ok = false; return '0'; }
    return String(n);
  }).replace(/px/g, '').replace(/\s+/g, '');
  if (!ok || !/^[\d.]+(?:[+*\-/][\d.]+)*$/.test(value_)) return null;
  // The expressions here are additions and multiplications only.
  const terms = value_.split('+');
  let total = 0;
  for (const term of terms) {
    const product = term.split('*').map(Number).reduce((a, b) => a * b, 1);
    if (Number.isNaN(product)) return null;
    total += product;
  }
  return total;
}

/** A scale factor, either literal or through the custom property. */
function scaleOf(transform, css) {
  const literal = String(transform || '').match(/scale\(\s*(-?[\d.]+)\s*\)/);
  if (literal) return Number(literal[1]);
  // `var(--gen1-panel-scale, 1.5)`: the fallback matters, because a missing
  // custom property makes the whole transform invalid and the panel then renders
  // unscaled and off-centre — the mangled Generation 1 frame from the report.
  const variable = String(transform || '').match(/scale\(\s*var\(--gen1-panel-scale(?:\s*,\s*(-?[\d.]+))?\)\s*\)/);
  if (variable) {
    const declared = value(block(css, 'body.visual-gen1'), '--gen1-panel-scale');
    return number(declared) || (variable[1] ? Number(variable[1]) : null);
  }
  return null;
}

test('the box is the Generation 2 size, centred', () => {
  const skin = block(GEN1, 'body.visual-gen1');
  const scale = number(value(skin, '--gen1-panel-scale'));
  // Unscaled: the same 1235×590 box Visual Putih draws. Reported twice as "too
  // big" at 1.5× and again at 1.3×, with Generation 2 as the reference size.
  assert.equal(scale, 1, `the box matches Generation 2, got ${scale}`);

  const width = FRAME.width * scale;
  const margin = (STAGE.width - width) / 2;
  assert.ok(margin >= 300, `the box leaves sky either side (${margin}px)`);
  const share = width / STAGE.width;
  assert.ok(share > 0.6 && share <= 0.7, `the panel covers ${(100 * share).toFixed(1)}% of the width`);

  const top = resolveLength(value(block(GEN1, 'body.visual-gen1 #content-frame'), 'top'), GEN1);
  const bottom = top + CONTENT_BOTTOM * scale;
  assert.ok(bottom < STAGE.height, 'the panel still fits above the bar');
  assert.ok(top > 150, `the group is centred, not pushed up (${top}px)`);
});

test('the frame is centred rather than parked on the left', () => {
  const frame = block(GEN1, 'body.visual-gen1 #content-frame');
  assert.ok(frame, 'the skin positions the content frame');
  assert.equal(value(frame, 'left'), '50%', 'centred horizontally');
  assert.match(value(frame, 'transform') || '', /translateX\(-50%\)/, 'pulled back by half its width');
  // Scaled to the Generation 2 box size: 1, but still through the variable, so a
  // browser with a stale sheet cannot render it unscaled and off-centre.
  assert.equal(scaleOf(value(frame, 'transform'), GEN1), 1, 'and sized like Generation 2');
});

test('the crawl sits right under the panel, at the same width', () => {
  const crawler = block(GEN1, 'body.visual-gen1 #crawler-container');
  assert.ok(crawler, 'the skin positions the bar');
  assert.equal(value(crawler, 'left'), '50%');

  const transform = value(crawler, 'transform');
  assert.match(transform || '', /translateX\(-50%\)/);
  const frameScale = scaleOf(value(block(GEN1, 'body.visual-gen1 #content-frame'), 'transform'), GEN1);
  assert.equal(scaleOf(transform, GEN1), frameScale, 'both are scaled the same, so the widths match');

  const frameTop = resolveLength(value(block(GEN1, 'body.visual-gen1 #content-frame'), 'top'), GEN1);
  const top = resolveLength(value(crawler, 'top'), GEN1);
  assert.ok(top !== null, `the bar top must be resolvable, got ${value(crawler, 'top')}`);
  const panelBottom = frameTop + FRAME.height * frameScale;
  assert.ok(top >= panelBottom, `the bar starts at ${top}, the panel ends at ${panelBottom}`);
  assert.ok(top - panelBottom < 24, `the bar is close under the panel (${top - panelBottom}px)`);
  assert.ok(top - panelBottom > 4, `and clearly separated from it (${top - panelBottom}px)`);

  const height = number(value(crawler, 'height'));
  assert.ok(top + height * frameScale <= STAGE.height, 'the bar still fits on the stage');
});

test('the segment strip is gone in this skin only', () => {
  const strip = block(GEN1, 'body.visual-gen1 #timeline-container');
  assert.ok(strip, 'generation 1 styles the strip');
  assert.equal(value(strip, 'display'), 'none', 'the reference has no segment tabs');

  for (const [index, css] of OTHERS.entries()) {
    const generic = block(css, '#timeline-container');
    if (!generic) continue;
    assert.notEqual(value(generic, 'display'), 'none', `stylesheet ${index} must keep the strip for other visuals`);
  }
  const shared = OTHERS.join('\n');
  assert.ok(!/body\.visual-(classic|xd)\s+#timeline-container[^{]*\{[^}]*display\s*:\s*none/.test(shared));
});

test('the readings are smaller than the shared type and keep off the edge', async () => {
  // At the shared 60px the readings were the same size as the dial number and
  // the long ones ran into the panel's border, which clipped the last glyph.
  const conditions = await readFile(new URL('../css/currentconditions.css', import.meta.url), 'utf8')
    .then(stripComments);
  const base = number(value(block(conditions, '.cc-text'), 'font-size'));
  const label = number(value(block(GEN1, 'body.visual-gen1 #current-page .cc-horizontal-group .cc-text.cc-left'), 'font-size'));
  const reading = number(value(block(GEN1, 'body.visual-gen1 #current-page .cc-horizontal-group .cc-text:not(.cc-left)'), 'font-size'));
  const column = block(GEN1, 'body.visual-gen1 #cc-container');

  assert.ok(base > 0, 'the shared stylesheet sizes the readings');
  assert.ok(label < reading, 'the label is set below its reading');
  assert.ok(reading < base, 'and both are below the shared size');
  assert.ok(label >= 30, 'still legible');
  assert.ok(number(value(column, 'margin-right')) >= 20, 'values stop before the panel border');
});

test('the seven day header clears the place strip', () => {
  // An id may not start with a digit: the old `#7day-page` rule was dropped by
  // every browser, so the page kept the generic box and the strip sliced the
  // tops off the day names.
  assert.ok(!/#7day-page/.test(GEN1), 'no selector starts with a digit');
  const rule = block(GEN1, 'body.visual-gen1 [id="7day-page"] .page-content-container');
  assert.ok(rule, 'the seven day box is styled');
  assert.match(value(rule, 'background-image'), /7_day_box\.png/, 'with its own artwork');
  assert.ok(number(value(rule, 'padding-top')) >= 20, 'and the cards start below the strip');
});

test('the network mark sits in the lower display line', () => {
  // It used to hang at the bottom right of the picture, which was empty sky
  // while the box was 1235px wide. With the box filling the frame that corner
  // is product, so the mark moved into the blue lower display line.
  const logo = block(GEN1, 'body.visual-gen1 #gen1-logo');
  const bar = block(GEN1, 'body.visual-gen1 #crawler-container');
  const barTop = number(value(bar, 'top'));
  const barHeight = number(value(bar, 'height'));

  const top = number(value(logo, 'top'));
  const size = number(value(logo, 'height'));
  const right = number(value(logo, 'right'));

  assert.ok(top >= barTop, 'inside the lower display line');
  assert.ok(top + size <= barTop + barHeight, 'and inside its blue band');
  assert.ok(right + size < STAGE.width / 2, 'near the right edge');
  assert.ok(size <= 60, 'small enough not to cover the product');
  assert.ok(Number(value(logo, 'z-index')) > 0, 'painted over the line');
});
