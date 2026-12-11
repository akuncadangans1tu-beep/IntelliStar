/**
 * Layout regressions that once left the on-screen panel empty.
 *
 * The show only paints inside #content-frame (1235×590, overflow: hidden), so a
 * page that keeps a left/top offset is invisible: the panel looks like a dark
 * rectangle while the crawler, timeline and infobar keep running. These checks
 * are static because the repository has no headless browser.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const CSS_DIR = new URL('../css/', import.meta.url);

async function readCss(name) {
  return readFile(new URL(name, CSS_DIR), 'utf8');
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Every `selector { ... }` block whose selector mentions a page container. */
function pageBlocks(css) {
  const blocks = [];
  const source = stripComments(css);
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(source)) !== null) {
    const selector = match[1].trim().replace(/\s+/g, ' ');
    if (!/page/i.test(selector)) continue;
    const offset = {};
    for (const prop of ['left', 'top']) {
      const hit = match[2].match(new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;]+)`, 'i'));
      if (hit) offset[prop] = hit[1].trim();
    }
    blocks.push({ selector, offset, body: match[2] });
  }
  return blocks;
}

test('no stylesheet parks a page outside the content frame', async () => {
  const files = (await readdir(CSS_DIR)).filter((name) => name.endsWith('.css'));
  assert.ok(files.length > 5);
  for (const file of files) {
    const css = await readCss(file);
    for (const block of pageBlocks(css)) {
      for (const [prop, value] of Object.entries(block.offset)) {
        assert.doesNotMatch(
          value,
          /\b100%\b/,
          `${file}: "${block.selector}" sets ${prop}: ${value}; pages must stay at the frame origin and move with transforms`,
        );
      }
    }
  }
});

test('#current-page rests at the frame origin', async () => {
  const css = await readCss('currentconditions.css');
  const current = pageBlocks(css).find((block) => block.selector.includes('#current-page'));
  assert.ok(current, '#current-page must be styled');
  assert.equal(current.offset.left ?? '0', '0');
  assert.equal(current.offset.top ?? '0', '0');
});

test('pages slide with transforms, not with left/top', async () => {
  const css = await readCss('page.css');
  assert.match(css, /\.page-container\s*\{[^}]*left:\s*0;/);
  assert.match(css, /\.page-container\s*\{[^}]*top:\s*0;/);
  assert.match(css, /\.page-container\s*\{[^}]*transform:\s*translate3d\(0,\s*0,\s*0\)/);
  assert.match(css, /\.regular-page-container\s*\{[^}]*transform:\s*translate3d\(101%/);
});

test('the page entrance pins left/top and returns to the origin', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const start = app.indexOf('function preparePage');
  const prepare = app.slice(start, app.indexOf('\nfunction ', start + 10));
  assert.match(prepare, /el\.style\.left = '0px'/);
  assert.match(prepare, /el\.style\.top = '0px'/);
  assert.match(prepare, /el\.style\.transform = PAGE_HOME/);
  assert.doesNotMatch(app, /transition:\s*left|style\.transition = 'left/);
});

test('the content frame keeps its own stacking layer', async () => {
  const extras = await readCss('extras.css');
  assert.match(extras, /#content-container\s*\{\s*z-index:\s*2;/, 'panel backdrop below the pages');
  assert.match(extras, /#content-frame\s*\{\s*z-index:\s*3;/, 'pages above the backdrop');
});

test('every page rests off-frame until it is staged', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const pages = [...html.matchAll(/<div id="([\w-]+)" class="([^"]*page-container[^"]*)"/g)];
  assert.ok(pages.length >= 8, 'expected the show pages in index.html');
  for (const [, id, classes] of pages) {
    const resting = /regular-page-container|alert-page-container/.test(classes);
    assert.ok(
      resting,
      `#${id} must rest off-frame (regular-page-container/alert-page-container) so it cannot bleed through the greeting screen`,
    );
  }
});

test('only one page can be on stage at a time', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  const start = app.indexOf('function preparePage');
  const prepare = app.slice(start, app.indexOf('\nfunction ', start + 10));
  assert.match(
    prepare,
    /document\.querySelectorAll\('\.page-container'\)\.forEach/,
    'staging a page must push every other page off-frame',
  );
  assert.match(prepare, /page === el/);
});

test('a hidden tab pauses the show and resumes where it left off', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.match(app, /addEventListener\('visibilitychange', handleVisibility\)/);
  assert.match(app, /function handleVisibility\(\)/);
  assert.match(app, /stage\.pausedIndex = stage\.index/, 'pause remembers the page');
  assert.match(app, /resumeShow\(index\)/, 'returning to the tab resumes');
  assert.match(app, /async function resumeShow\(/);
  assert.match(app, /await playSegments\(segments, Math\.min\(Math\.max\(index, 0\)/, 'resume restarts that page');
});
