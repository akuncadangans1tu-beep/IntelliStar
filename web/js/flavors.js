/**
 * flavors.js — presentation "flavors" (segment playlists).
 *
 * This is a direct port of renderE's presentation-product concept to the web:
 * each segment corresponds to one of renderE's `Local_*` products, and a
 * flavor is an ordered list of segments with durations. The difference is that
 * renderE loads these from its SCMT datastore, while here the same idea is
 * expressed as small immutable definitions that can be unit-tested.
 *
 * renderE products → segments:
 *   Config.1.Local_CurrentConditions → current
 *   Config.1.Local_Radar             → radar / zoomedRadar
 *   Config.1.Local_Today             → today
 *   Config.1.Local_Tonight           → tonight
 *   Config.1.Local_Tomorrow          → tomorrow / tomorrowNight
 *   Config.1.Local_7Day              → outlook
 *   Config.1.Local_Alert             → singleAlert / multipleAlerts
 */

export const SEGMENTS = {
  singleAlert: {
    page: 'single-alert-page', label: 'timeline.alert', product: 'Local_Alert', dur: 7000, logo: '8logo.svg',
  },
  multipleAlerts: {
    page: 'multiple-alerts-page', label: 'timeline.alert', product: 'Local_Alert', dur: 7000, logo: '8logo.svg',
  },
  current: {
    page: 'current-page', label: 'timeline.now', product: 'Local_CurrentConditions', dur: 9000, logo: 'thermometer.svg',
  },
  radar: {
    page: 'radar-page', label: 'timeline.radar', product: 'Local_Radar', dur: 8000, logo: 'radar1.svg',
  },
  zoomedRadar: {
    page: 'zoomed-radar-page', label: 'timeline.radarZoom', product: 'Local_Radar', dur: 8000, logo: 'radar2.svg',
  },
  today: {
    page: 'today-page', label: 'timeline.today', product: 'Local_Today', dur: 10000, logo: 'calendar.svg',
  },
  tonight: {
    page: 'tonight-page', label: 'timeline.tonight', product: 'Local_Tonight', dur: 10000, logo: 'calendar.svg',
  },
  tomorrow: {
    page: 'tomorrow-page', label: 'timeline.tomorrow', product: 'Local_Tomorrow', dur: 10000, logo: 'calendar.svg',
  },
  tomorrowNight: {
    page: 'tomorrow-night-page', label: 'timeline.tomorrowNight', product: 'Local_Tomorrow', dur: 10000, logo: 'calendar.svg',
  },
  hourly: {
    page: 'hourly-page', label: 'timeline.hourly', product: 'Local_Hourly', dur: 9000, logo: 'thermometer.svg',
  },
  lastYear: {
    page: 'last-year-page', label: 'timeline.lastYear', product: 'Local_LastYear', dur: 8000, logo: 'week.svg',
  },
  outlook: {
    page: '7day-page', label: 'timeline.outlook', product: 'Local_7Day', dur: 13000, logo: 'week.svg',
  },
  almanac: {
    page: 'almanac-page', label: 'timeline.almanac', product: 'Local_Almanac', dur: 8000, logo: 'week.svg',
  },
  airQuality: {
    page: 'air-page', label: 'timeline.air', product: 'Local_AirQuality', dur: 8000, logo: 'thermometer.svg',
  },
  regional: {
    page: 'regional-page', label: 'timeline.regional', product: 'Local_Regional', dur: 9000, logo: 'radar1.svg',
  },
};

export const FLAVOR_IDS = ['auto', 'full', 'compact', 'storm'];

/**
 * Build the ordered segment list for a flavor.
 *
 * @param {'auto'|'full'|'compact'|'storm'} flavor
 * @param {{alerts?: number, isDay?: boolean}} context
 */
export function buildSegments(flavor, { alerts = 0, isDay = true } = {}) {
  const alertSegments = alerts === 1
    ? ['singleAlert']
    : alerts > 1 ? ['multipleAlerts'] : [];

  let ids;
  if (flavor === 'compact') {
    // "Ringkas" is a shorter show, not a show without a map or without its
    // warnings: the local radar stays, and an active alert still opens the
    // broadcast. Dropping the alert page here made the preview switch look
    // broken — the sample alert aired on "Otomatis" and vanished on "Ringkas".
    ids = [...alertSegments, 'current', 'radar', 'today', 'hourly', 'lastYear', 'outlook'];
  } else if (flavor === 'storm') {
    ids = [...alertSegments, 'current', 'radar', 'zoomedRadar', 'today', 'hourly', 'lastYear', 'outlook'];
  } else if (flavor === 'full') {
    ids = [
      ...alertSegments,
      'current', 'radar', 'regional', 'today', 'tonight', 'tomorrow', 'tomorrowNight', 'hourly', 'lastYear', 'almanac', 'airQuality', 'outlook',
    ];
  } else if (alerts > 0) {
    ids = [...alertSegments, 'current', 'radar', 'zoomedRadar', 'regional', 'today', 'tonight', 'hourly', 'lastYear', 'almanac', 'airQuality', 'outlook'];
  } else if (isDay) {
    ids = ['current', 'radar', 'regional', 'today', 'tonight', 'tomorrow', 'hourly', 'lastYear', 'almanac', 'airQuality', 'outlook'];
  } else {
    ids = ['current', 'radar', 'regional', 'tonight', 'tomorrow', 'tomorrowNight', 'hourly', 'lastYear', 'almanac', 'airQuality', 'outlook'];
  }

  return ids.map((id) => {
    if (!SEGMENTS[id]) throw new Error(`Unknown segment: ${id}`);
    return { id, ...SEGMENTS[id] };
  });
}

/** Total runtime of a flavor in milliseconds. */
export function flavorDuration(segments) {
  return segments.reduce((sum, segment) => sum + segment.dur, 0);
}

/** Shortest/longest a page may run once a flavor target is applied. */
export const SEGMENT_MIN_MS = 5000;
export const SEGMENT_MAX_MS = 18000;

/**
 * Scale a flavor so the whole loop lands near `targetSeconds` (the IntelliStar
 * "60 / 90 / 120 s" dial). Each page is clamped so nothing becomes a blink or a
 * stall, which means the result is approximate by design.
 *
 * @param {Array<{dur:number}>} segments
 * @param {number|null} targetSeconds null/0 keeps the built-in timing.
 */
export function fitDuration(segments, targetSeconds) {
  const target = Number(targetSeconds) * 1000;
  if (!Number.isFinite(target) || target <= 0 || !segments.length) return segments;
  const base = flavorDuration(segments);
  if (!base) return segments;
  const factor = target / base;
  return segments.map((segment) => ({
    ...segment,
    dur: Math.round(Math.min(SEGMENT_MAX_MS, Math.max(SEGMENT_MIN_MS, segment.dur * factor))),
  }));
}
