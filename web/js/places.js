/**
 * places.js — built-in place list.
 *
 * Used as the last-resort search fallback when the geocoders are unreachable
 * every geocoding service is unreachable. Coordinates are approximate city
 * centres, which is all the forecast and radar need.
 */

export const PLACES = [
  { name: 'Palembang', region: 'Sumatera Selatan', country: 'Indonesia', countryCode: 'ID', lat: -2.9909, lon: 104.7565, population: 1700000 },
  { name: 'Jakarta', region: 'DKI Jakarta', country: 'Indonesia', countryCode: 'ID', lat: -6.2088, lon: 106.8456, population: 10000000 },
  { name: 'Bandung', region: 'Jawa Barat', country: 'Indonesia', countryCode: 'ID', lat: -6.9175, lon: 107.6191, population: 2500000 },
  { name: 'Surabaya', region: 'Jawa Timur', country: 'Indonesia', countryCode: 'ID', lat: -7.2575, lon: 112.7521, population: 2900000 },
  { name: 'Medan', region: 'Sumatera Utara', country: 'Indonesia', countryCode: 'ID', lat: 3.5952, lon: 98.6722, population: 2400000 },
  { name: 'Makassar', region: 'Sulawesi Selatan', country: 'Indonesia', countryCode: 'ID', lat: -5.1477, lon: 119.4327, population: 1400000 },
  { name: 'Denpasar', region: 'Bali', country: 'Indonesia', countryCode: 'ID', lat: -8.6705, lon: 115.2126, population: 900000 },
  { name: 'Jayapura', region: 'Papua', country: 'Indonesia', countryCode: 'ID', lat: -2.5916, lon: 140.669, population: 400000 },

  { name: 'Yogyakarta', region: 'DI Yogyakarta', country: 'Indonesia', countryCode: 'ID', lat: -7.7956, lon: 110.3695, population: 420000 },
  { name: 'Semarang', region: 'Jawa Tengah', country: 'Indonesia', countryCode: 'ID', lat: -6.9667, lon: 110.4167, population: 1600000 },
  { name: 'Surakarta', region: 'Jawa Tengah', country: 'Indonesia', countryCode: 'ID', lat: -7.5755, lon: 110.8243, population: 520000 },
  { name: 'Malang', region: 'Jawa Timur', country: 'Indonesia', countryCode: 'ID', lat: -7.9666, lon: 112.6326, population: 850000 },
  { name: 'Balikpapan', region: 'Kalimantan Timur', country: 'Indonesia', countryCode: 'ID', lat: -1.2379, lon: 116.8529, population: 640000 },
  { name: 'Banjarmasin', region: 'Kalimantan Selatan', country: 'Indonesia', countryCode: 'ID', lat: -3.3186, lon: 114.5944, population: 660000 },
  { name: 'Pontianak', region: 'Kalimantan Barat', country: 'Indonesia', countryCode: 'ID', lat: -0.0263, lon: 109.3425, population: 660000 },
  { name: 'Samarinda', region: 'Kalimantan Timur', country: 'Indonesia', countryCode: 'ID', lat: -0.5022, lon: 117.1536, population: 750000 },
  { name: 'Manado', region: 'Sulawesi Utara', country: 'Indonesia', countryCode: 'ID', lat: 1.4748, lon: 124.8421, population: 450000 },
  { name: 'Padang', region: 'Sumatera Barat', country: 'Indonesia', countryCode: 'ID', lat: -0.9471, lon: 100.4172, population: 900000 },
  { name: 'Pekanbaru', region: 'Riau', country: 'Indonesia', countryCode: 'ID', lat: 0.5071, lon: 101.4478, population: 950000 },
  { name: 'Jambi', region: 'Jambi', country: 'Indonesia', countryCode: 'ID', lat: -1.6101, lon: 103.6131, population: 600000 },
  { name: 'Bengkulu', region: 'Bengkulu', country: 'Indonesia', countryCode: 'ID', lat: -3.8004, lon: 102.2655, population: 380000 },
  { name: 'Bandar Lampung', region: 'Lampung', country: 'Indonesia', countryCode: 'ID', lat: -5.4292, lon: 105.2610, population: 1100000 },
  { name: 'Mataram', region: 'Nusa Tenggara Barat', country: 'Indonesia', countryCode: 'ID', lat: -8.5833, lon: 116.1167, population: 430000 },
  { name: 'Kupang', region: 'Nusa Tenggara Timur', country: 'Indonesia', countryCode: 'ID', lat: -10.1772, lon: 123.6070, population: 360000 },
  { name: 'Ambon', region: 'Maluku', country: 'Indonesia', countryCode: 'ID', lat: -3.6954, lon: 128.1814, population: 340000 },
  { name: 'Ternate', region: 'Maluku Utara', country: 'Indonesia', countryCode: 'ID', lat: 0.7900, lon: 127.3800, population: 200000 },
  { name: 'Batam', region: 'Kepulauan Riau', country: 'Indonesia', countryCode: 'ID', lat: 1.1300, lon: 104.0500, population: 1200000 },
  { name: 'Cirebon', region: 'Jawa Barat', country: 'Indonesia', countryCode: 'ID', lat: -6.7063, lon: 108.5570, population: 340000 },
  { name: 'Tarakan', region: 'Kalimantan Utara', country: 'Indonesia', countryCode: 'ID', lat: 3.3274, lon: 117.5754, population: 240000 },
  { name: 'Sabang', region: 'Aceh', country: 'Indonesia', countryCode: 'ID', lat: 5.8930, lon: 95.3210, population: 40000 },

  { name: 'Kuala Lumpur', region: 'Federal Territory', country: 'Malaysia', countryCode: 'MY', lat: 3.1390, lon: 101.6869, population: 1800000 },
  { name: 'Singapore', region: '', country: 'Singapore', countryCode: 'SG', lat: 1.3521, lon: 103.8198, population: 5600000 },
  { name: 'Bangkok', region: '', country: 'Thailand', countryCode: 'TH', lat: 13.7563, lon: 100.5018, population: 10000000 },
  { name: 'Manila', region: 'Metro Manila', country: 'Philippines', countryCode: 'PH', lat: 14.5995, lon: 120.9842, population: 1600000 },
  { name: 'Hanoi', region: '', country: 'Vietnam', countryCode: 'VN', lat: 21.0278, lon: 105.8342, population: 8000000 },
  { name: 'Sydney', region: 'New South Wales', country: 'Australia', countryCode: 'AU', lat: -33.8688, lon: 151.2093, population: 5300000 },
  { name: 'Melbourne', region: 'Victoria', country: 'Australia', countryCode: 'AU', lat: -37.8136, lon: 144.9631, population: 5000000 },
  { name: 'Tokyo', region: '', country: 'Japan', countryCode: 'JP', lat: 35.6762, lon: 139.6503, population: 14000000 },
  { name: 'Seoul', region: '', country: 'South Korea', countryCode: 'KR', lat: 37.5665, lon: 126.9780, population: 9700000 },
  { name: 'Hong Kong', region: '', country: 'China', countryCode: 'HK', lat: 22.3193, lon: 114.1694, population: 7400000 },
  { name: 'Taipei', region: '', country: 'Taiwan', countryCode: 'TW', lat: 25.0330, lon: 121.5654, population: 2600000 },
  { name: 'Dubai', region: '', country: 'United Arab Emirates', countryCode: 'AE', lat: 25.2048, lon: 55.2708, population: 3300000 },
  { name: 'London', region: 'England', country: 'United Kingdom', countryCode: 'GB', lat: 51.5072, lon: -0.1276, population: 9000000 },
  { name: 'Paris', region: 'Île-de-France', country: 'France', countryCode: 'FR', lat: 48.8566, lon: 2.3522, population: 2100000 },
  { name: 'Amsterdam', region: 'North Holland', country: 'Netherlands', countryCode: 'NL', lat: 52.3676, lon: 4.9041, population: 900000 },
  { name: 'Berlin', region: '', country: 'Germany', countryCode: 'DE', lat: 52.5200, lon: 13.4050, population: 3600000 },
  { name: 'Istanbul', region: '', country: 'Turkey', countryCode: 'TR', lat: 41.0082, lon: 28.9784, population: 15000000 },
  { name: 'Moscow', region: '', country: 'Russia', countryCode: 'RU', lat: 55.7558, lon: 37.6173, population: 12000000 },
  { name: 'Cairo', region: '', country: 'Egypt', countryCode: 'EG', lat: 30.0444, lon: 31.2357, population: 9500000 },
  { name: 'Johannesburg', region: 'Gauteng', country: 'South Africa', countryCode: 'ZA', lat: -26.2041, lon: 28.0473, population: 5600000 },
  { name: 'New York', region: 'New York', country: 'United States', countryCode: 'US', lat: 40.7128, lon: -74.0060, population: 8300000 },
  { name: 'Los Angeles', region: 'California', country: 'United States', countryCode: 'US', lat: 34.0522, lon: -118.2437, population: 3900000 },
  { name: 'Chicago', region: 'Illinois', country: 'United States', countryCode: 'US', lat: 41.8781, lon: -87.6298, population: 2700000 },
  { name: 'Miami', region: 'Florida', country: 'United States', countryCode: 'US', lat: 25.7617, lon: -80.1918, population: 450000 },
  { name: 'Toronto', region: 'Ontario', country: 'Canada', countryCode: 'CA', lat: 43.6532, lon: -79.3832, population: 2900000 },
  { name: 'Mexico City', region: '', country: 'Mexico', countryCode: 'MX', lat: 19.4326, lon: -99.1332, population: 9200000 },
  { name: 'São Paulo', region: 'São Paulo', country: 'Brazil', countryCode: 'BR', lat: -23.5505, lon: -46.6333, population: 12300000 },
  { name: 'Reykjavík', region: 'Capital Region', country: 'Iceland', countryCode: 'IS', lat: 64.1466, lon: -21.9426, population: 130000 },
];

export const QUICK_PLACES = PLACES.slice(0, 8);

function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Offline place search over the built-in list. */
export function searchLocalPlaces(query, limit = 8) {
  const needle = normalize(query).trim();
  if (needle.length < 2) return [];
  const scored = [];
  for (const place of PLACES) {
    const name = normalize(place.name);
    const region = normalize(place.region);
    const country = normalize(place.country);
    let score = 0;
    if (name === needle) score = 100;
    else if (name.startsWith(needle)) score = 80;
    else if (name.includes(needle)) score = 60;
    else if (region.includes(needle)) score = 40;
    else if (country.includes(needle)) score = 20;
    if (score) scored.push({ ...place, score: score + Math.log10((place.population || 0) + 10) });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ score, ...place }) => place);
}
