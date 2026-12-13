/**
 * timing.js — how long a page stays on screen.
 *
 * A page has a designed length, but it also has to last as long as the voice
 * reading it. The two rules live here, free of the DOM, so they can be tested
 * with numbers instead of by watching a broadcast:
 *
 *   • a forecast page gets its own length, plus whatever the narration needs,
 *     up to a little over the designed time — the loop must keep moving;
 *   • an alert page is different. A warning is read out in full: the event, the
 *     area, the expiry, and the issuing office's instructions. Cutting that off
 *     mid-sentence is worse than a long page, so it gets a floor (never a
 *     flash), the whole estimated reading, and a ceiling only so a 2,000-word
 *     CAP document cannot stall the loop.
 */

/** How much extra a normal page may take for its narration. */
export const NARRATION_EXTEND_MAX_MS = 16000;

/** An alert page never flashes past; this is its minimum. */
export const ALERT_HOLD_MIN_MS = 12000;

/** …and never holds the loop hostage; this is its maximum. */
export const ALERT_HOLD_MAX_MS = 90000;

/** Margin after the last spoken word, so the page does not vanish on the tail. */
const ALERT_TAIL_MS = 1500;
const PAGE_TAIL_MS = 500;

/** True for the two pages that carry a warning. */
export function isAlertPage(page) {
  return page === 'single-alert-page' || page === 'multiple-alerts-page';
}

/** A forecast page: its own length, extended for the voice, within reason. */
export function narrationHoldMs(baseMs, neededMs) {
  if (!Number.isFinite(neededMs) || neededMs <= 0) return baseMs;
  return Math.min(baseMs + NARRATION_EXTEND_MAX_MS, Math.max(baseMs, neededMs + PAGE_TAIL_MS));
}

/** An alert page: the whole reading, with a floor and a ceiling. */
export function alertHoldMs(baseMs, neededMs) {
  const floor = Math.max(Number(baseMs) || 0, ALERT_HOLD_MIN_MS);
  if (!Number.isFinite(neededMs) || neededMs <= 0) return floor;
  return Math.min(ALERT_HOLD_MAX_MS, Math.max(floor, neededMs + ALERT_TAIL_MS));
}
