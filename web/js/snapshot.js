/**
 * snapshot.js — save the broadcast frame as a PNG.
 *
 * The frame is DOM + CSS, not a canvas, so there is no pixels to read. The one
 * thing every browser can rasterise from markup is an SVG image, so the frame is
 * serialised into an <svg><foreignObject>, with every stylesheet, font, image
 * and background inlined as a data URL first — otherwise the SVG would load in a
 * vacuum with no styling and no pictures.
 *
 * Everything it needs is local (the app ships its own fonts, icons and photos),
 * so this works offline and never uploads the frame anywhere.
 */

const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

function mimeFor(url, fallback = 'application/octet-stream') {
  const clean = String(url).split(/[?#]/)[0];
  const ext = clean.slice(clean.lastIndexOf('.') + 1).toLowerCase();
  return MIME[ext] || fallback;
}

/** Fetch a local file and return it as a data URL (or null). */
async function toDataUrl(url) {
  try {
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const type = blob.type || mimeFor(url);
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(new Blob([blob], { type }));
    });
  } catch {
    return null;
  }
}

/** Absolute URL for a CSS `url(...)` or an `src`, resolved against `base`. */
function absolutise(value, base) {
  try {
    return new URL(value, base).href;
  } catch {
    return null;
  }
}

/**
 * Rewrite every `url(...)` in a stylesheet to a data URL.
 * Fonts and background photos are the reason this is needed.
 */
async function inlineCssUrls(css, base, cache) {
  const found = new Set();
  css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_, _quote, url) => {
    if (!/^(data:|https?:)/i.test(url) || url.startsWith(location.origin)) found.add(url);
    return '';
  });
  const results = new Map();
  await Promise.all(
    [...found].map(async (url) => {
      const absolute = absolutise(url, base);
      if (!absolute) return;
      if (!cache.has(absolute)) cache.set(absolute, await toDataUrl(absolute));
      const data = cache.get(absolute);
      if (data) results.set(url, data);
    }),
  );
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, quote, url) => {
    const data = results.get(url);
    return data ? `url("${data}")` : whole;
  });
}

/** Every stylesheet the page is using, inlined and with its assets embedded. */
export async function inlineStyles(doc = document) {
  const links = [...doc.querySelectorAll('link[rel="stylesheet"]')].map((link) => link.href);
  const cache = new Map();
  const blocks = [];
  for (const href of links) {
    try {
      const res = await fetch(href, { cache: 'force-cache' });
      if (!res.ok) continue;
      let text = await res.text();
      // @import would point outside the inlined sheet; the app does not use it.
      text = text.replace(/@import[^;]+;/g, '');
      blocks.push(await inlineCssUrls(text, href, cache));
    } catch {
      /* a sheet that cannot be read simply does not travel with the picture */
    }
  }
  const inline = [...doc.querySelectorAll('style')].map((style) => style.textContent || '');
  return [...blocks, ...inline].join('\n');
}

/** Every <img> in the subtree, replaced by its data URL. */
async function inlineImages(root, cache) {
  const images = [...root.querySelectorAll('img')];
  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute('src');
      if (!src || src.startsWith('data:')) return;
      const absolute = absolutise(src, document.baseURI);
      if (!absolute) return;
      if (!cache.has(absolute)) cache.set(absolute, await toDataUrl(absolute));
      const data = cache.get(absolute);
      if (data) img.setAttribute('src', data);
    }),
  );
}

/**
 * Render `root` (defaults to the broadcast frame) into a PNG blob.
 *
 * @param {{width?: number, height?: number, root?: Element, doc?: Document}} opts
 * @returns {Promise<Blob>}
 */
export async function captureFrame({ width = 1920, height = 1080, root = null, doc = document } = {}) {
  const frame = root || doc.getElementById('render-frame');
  if (!frame) throw new Error('frame missing');

  const clone = frame.cloneNode(true);
  const cache = new Map();

  // The screenshot is of the frame as it is *now*: drop the live-only bits that
  // would smear into it (a crawling marquee caught mid-transform).
  clone.querySelectorAll('#crawl-text').forEach((el) => {
    el.style.animation = 'none';
    el.style.transform = 'none';
  });

  const css = await inlineStyles(doc);
  await inlineImages(clone, cache);

  const holder = doc.createElement('div');
  holder.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  holder.style.cssText = `width:${width}px;height:${height}px;overflow:hidden;background:#000;`;
  holder.appendChild(clone);
  clone.setAttribute('style', `width:${width}px;height:${height}px;transform:none;margin:0;left:0;top:0;position:relative;`);

  const markup = new XMLSerializer().serializeToString(holder);
  // The SVG is parsed as XML, where a bare `&` or `<` is a fatal error — and CSS
  // comments and Leaflet's own selectors contain both. Entity-escape the sheet
  // before it goes inside <style>; the parser turns it back into the same text.
  const safeCss = css.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/]]>/g, ']]&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`
    + `<foreignObject width="100%" height="100%">`
    + `<style>${safeCss}</style>${markup}`
    + '</foreignObject></svg>';

  // A `blob:` URL would taint the canvas (the browser treats it as foreign),
  // and a tainted canvas cannot be exported. A `data:` URL is the one form of
  // SVG image Chrome will draw *and* let us read back.
  const url = svgDataUrl(svg);
  const image = await new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'sync';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('the frame could not be drawn'));
    img.src = url;
  });
  const canvas = doc.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, width, height);
  return await new Promise((resolve, reject) => {
    canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('the canvas produced nothing'))), 'image/png');
  });
}

/** UTF-8 safe base64 data URL for markup. */
export function svgDataUrl(svg) {
  const bytes = new TextEncoder().encode(svg);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

/** `Santa-Barbara-2024-05-01-2215.png` — sortable, no spaces, no slashes. */
export function snapshotName(place = '', date = new Date()) {
  const clean = String(place)
    .normalize('NFKD')
    // Drop the accents NFKD just split off, so "Bárbara" is "Barbara", not "Ba-rbara".
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'intellistar';
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${clean}-${stamp}.png`;
}
