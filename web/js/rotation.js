/**
 * rotation.js — a market with more than one town in it.
 *
 * A station that covers three cities does not pick one: it airs the same
 * broadcast for each in turn. The rules are small enough to live here, away from
 * the DOM, so the ring can be tested without a browser:
 *
 *   • at most three places, because a loop short enough to watch should come
 *     back around quickly;
 *   • the same town cannot be added twice (two chips for Palembang would just
 *     air Palembang twice);
 *   • "next" is the one after the city currently on air, wrapping to the first.
 */

export const MAX_ROTATION = 3;

/** Two places are the same place when they are within ~100 m of each other. */
export function samePlace(a, b) {
  if (!a || !b) return false;
  const dLat = Math.abs(Number(a.lat) - Number(b.lat));
  const dLon = Math.abs(Number(a.lon) - Number(b.lon));
  if (Number.isFinite(dLat) && Number.isFinite(dLon) && dLat < 0.001 && dLon < 0.001) return true;
  // Coordinates missing or identical by name: fall back to the label.
  const name = (value) => String(value?.name || '').trim().toLowerCase();
  return Boolean(name(a)) && name(a) === name(b);
}

function clean(place) {
  return {
    name: String(place?.name || '').trim() || '—',
    lat: Number(place?.lat),
    lon: Number(place?.lon),
    region: String(place?.region || ''),
    country: String(place?.country || ''),
    countryCode: String(place?.countryCode || ''),
  };
}

/**
 * Add a place to the ring.
 *
 * @returns {{places: object[], added: boolean, reason?: 'duplicate'|'full'|'invalid'}}
 */
export function addPlace(places = [], place) {
  const list = Array.isArray(places) ? places.slice() : [];
  const candidate = clean(place);
  if (!Number.isFinite(candidate.lat) || !Number.isFinite(candidate.lon)) {
    return { places: list, added: false, reason: 'invalid' };
  }
  if (list.some((existing) => samePlace(existing, candidate))) {
    return { places: list, added: false, reason: 'duplicate' };
  }
  if (list.length >= MAX_ROTATION) {
    return { places: list, added: false, reason: 'full' };
  }
  return { places: [...list, candidate], added: true };
}

/** Remove by position, or by value when the caller has the place at hand. */
export function removePlace(places = [], target) {
  const list = Array.isArray(places) ? places : [];
  if (typeof target === 'number') {
    return list.filter((_, index) => index !== target);
  }
  return list.filter((existing) => !samePlace(existing, target));
}

/**
 * The place that airs after `current`, wrapping around.
 * With fewer than two places there is nothing to rotate to.
 */
export function nextPlace(places = [], current = null) {
  const list = Array.isArray(places) ? places : [];
  if (list.length < 2) return null;
  const index = list.findIndex((place) => samePlace(place, current));
  if (index === -1) return list[0];
  return list[(index + 1) % list.length];
}

/** Is there actually something to rotate through? */
export function isRotating(rotation) {
  return Boolean(rotation?.enabled) && Array.isArray(rotation?.places) && rotation.places.length > 1;
}

/** The ring as one sentence: `Palembang → Bandung → Medan`. */
export function describeRing(places = []) {
  return (Array.isArray(places) ? places : [])
    .map((place) => String(place?.name || '').trim())
    .filter(Boolean)
    .join(' → ');
}
