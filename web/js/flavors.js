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
  outlook: {
    page: '7day-page', label: 'timeline.outlook', product: 'Local_7Day', dur: 13000, logo: 'week.svg',
  },
  almanac: {
    page: 'almanac-page', label: 'timeline.almanac', product: 'Local_Almanac', dur: 8000, logo: 'week.svg',
  },
  airQuality: {
    page: 'air-page', label: 'timeline.air', product: 'Local_AirQuality', dur: 8000, logo: 'thermometer.svg',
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
    ids = ['current', 'today', 'outlook'];
  } else if (flavor === 'storm') {
    ids = [...alertSegments, 'current', 'radar', 'zoomedRadar', 'today', 'outlook'];
  } else if (flavor === 'full') {
    ids = [
      ...alertSegments,
      'current', 'radar', 'today', 'tonight', 'tomorrow', 'tomorrowNight', 'almanac', 'airQuality', 'outlook',
    ];
  } else if (alerts > 0) {
    ids = [...alertSegments, 'current', 'radar', 'zoomedRadar', 'today', 'tonight', 'almanac', 'airQuality', 'outlook'];
  } else if (isDay) {
    ids = ['current', 'radar', 'today', 'tonight', 'tomorrow', 'almanac', 'airQuality', 'outlook'];
  } else {
    ids = ['current', 'radar', 'tonight', 'tomorrow', 'tomorrowNight', 'almanac', 'airQuality', 'outlook'];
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
