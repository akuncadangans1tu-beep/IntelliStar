/**
 * perf.js — lightweight performance helpers.
 *
 * The emulator renders a fixed 1920×1080 canvas with animated CSS scenes and a
 * Leaflet radar. That is fine on a modern laptop, but older devices (4 cores or
 * less, low RAM, "reduce motion" enabled) drop frames. `lite` mode swaps the
 * expensive parts for static equivalents: no scene animation, no blur, no big
 * shadows, fewer radar frames and no number count-up animations.
 */

/** Best-effort guess: should this device start in lite mode? */
export function prefersLiteMode(env = globalThis) {
  const nav = env.navigator || {};
  if (typeof env.matchMedia === 'function') {
    try {
      if (env.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    } catch {
      /* matchMedia can throw in exotic embeds; ignore */
    }
  }
  const cores = Number(nav.hardwareConcurrency);
  if (Number.isFinite(cores) && cores > 0 && cores <= 4) return true;
  const memory = Number(nav.deviceMemory);
  if (Number.isFinite(memory) && memory > 0 && memory <= 4) return true;
  const connection = nav.connection;
  if (connection && connection.saveData === true) return true;
  return false;
}

/** Toggle the `lite` class that the stylesheets key off. */
export function applyLiteClass(doc, on) {
  if (!doc?.documentElement) return false;
  doc.documentElement.classList.toggle('lite', Boolean(on));
  return Boolean(on);
}

/** Radar animation budget for the current quality level. */
export function radarQuality(lite) {
  return lite
    ? { frames: 4, intervalMs: 1200 }
    : { frames: 6, intervalMs: 750 };
}
