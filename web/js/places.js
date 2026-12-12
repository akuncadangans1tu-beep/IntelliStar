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

/* ------------------------------------------------------------------ *
 * Region names (US states, Indonesian provinces)
 *
 * People type region names as if they were cities: "Arizona". Geocoders
 * happily answer with a village of the same name in another country (Open-Meteo
 * returns "Arizona, El Salvador" before the US state), which looks like a bug to
 * anyone typing a US state. These entries are matched exactly and shown first.
 * Coordinates point at the regional capital so the forecast is representative.
 * ------------------------------------------------------------------ */

export const REGIONS = [
  // United States
  { name: 'Alabama', code: 'AL', country: 'United States', countryCode: 'US', lat: 32.3668, lon: -86.3, population: 5024279 },
  { name: 'Alaska', code: 'AK', country: 'United States', countryCode: 'US', lat: 58.3019, lon: -134.4197, population: 733391 },
  { name: 'Arizona', code: 'AZ', country: 'United States', countryCode: 'US', lat: 33.4484, lon: -112.074, population: 7151502 },
  { name: 'Arkansas', code: 'AR', country: 'United States', countryCode: 'US', lat: 34.7465, lon: -92.2896, population: 3011524 },
  { name: 'California', code: 'CA', country: 'United States', countryCode: 'US', lat: 38.5816, lon: -121.4944, population: 39538223 },
  { name: 'Colorado', code: 'CO', country: 'United States', countryCode: 'US', lat: 39.7392, lon: -104.9903, population: 5773714 },
  { name: 'Connecticut', code: 'CT', country: 'United States', countryCode: 'US', lat: 41.7658, lon: -72.6734, population: 3605944 },
  { name: 'Delaware', code: 'DE', country: 'United States', countryCode: 'US', lat: 39.1582, lon: -75.5244, population: 989948 },
  { name: 'Florida', code: 'FL', country: 'United States', countryCode: 'US', lat: 30.4383, lon: -84.2807, population: 21538187 },
  { name: 'Georgia', code: 'GA', country: 'United States', countryCode: 'US', lat: 33.749, lon: -84.388, population: 10711908 },
  { name: 'Hawaii', code: 'HI', country: 'United States', countryCode: 'US', lat: 21.3069, lon: -157.8583, population: 1455271 },
  { name: 'Idaho', code: 'ID', country: 'United States', countryCode: 'US', lat: 43.615, lon: -116.2023, population: 1839106 },
  { name: 'Illinois', code: 'IL', country: 'United States', countryCode: 'US', lat: 39.7817, lon: -89.6501, population: 12812508 },
  { name: 'Indiana', code: 'IN', country: 'United States', countryCode: 'US', lat: 39.7684, lon: -86.1581, population: 6785528 },
  { name: 'Iowa', code: 'IA', country: 'United States', countryCode: 'US', lat: 41.5868, lon: -93.625, population: 3190369 },
  { name: 'Kansas', code: 'KS', country: 'United States', countryCode: 'US', lat: 39.0473, lon: -95.6752, population: 2937880 },
  { name: 'Kentucky', code: 'KY', country: 'United States', countryCode: 'US', lat: 38.2009, lon: -84.8733, population: 4505836 },
  { name: 'Louisiana', code: 'LA', country: 'United States', countryCode: 'US', lat: 30.4515, lon: -91.1871, population: 4657757 },
  { name: 'Maine', code: 'ME', country: 'United States', countryCode: 'US', lat: 44.3106, lon: -69.7795, population: 1362359 },
  { name: 'Maryland', code: 'MD', country: 'United States', countryCode: 'US', lat: 38.9784, lon: -76.4922, population: 6177224 },
  { name: 'Massachusetts', code: 'MA', country: 'United States', countryCode: 'US', lat: 42.3601, lon: -71.0589, population: 7029917 },
  { name: 'Michigan', code: 'MI', country: 'United States', countryCode: 'US', lat: 42.7325, lon: -84.5555, population: 10077331 },
  { name: 'Minnesota', code: 'MN', country: 'United States', countryCode: 'US', lat: 44.9537, lon: -93.09, population: 5706494 },
  { name: 'Mississippi', code: 'MS', country: 'United States', countryCode: 'US', lat: 32.2988, lon: -90.1848, population: 2961279 },
  { name: 'Missouri', code: 'MO', country: 'United States', countryCode: 'US', lat: 38.5767, lon: -92.1735, population: 6154914 },
  { name: 'Montana', code: 'MT', country: 'United States', countryCode: 'US', lat: 46.5891, lon: -112.0391, population: 1084225 },
  { name: 'Nebraska', code: 'NE', country: 'United States', countryCode: 'US', lat: 40.8136, lon: -96.7026, population: 1961504 },
  { name: 'Nevada', code: 'NV', country: 'United States', countryCode: 'US', lat: 39.1638, lon: -119.7674, population: 3104614 },
  { name: 'New Hampshire', code: 'NH', country: 'United States', countryCode: 'US', lat: 43.2081, lon: -71.5376, population: 1377529 },
  { name: 'New Jersey', code: 'NJ', country: 'United States', countryCode: 'US', lat: 40.2171, lon: -74.7429, population: 9288994 },
  { name: 'New Mexico', code: 'NM', country: 'United States', countryCode: 'US', lat: 35.687, lon: -105.9378, population: 2117522 },
  { name: 'New York', code: 'NY', country: 'United States', countryCode: 'US', lat: 42.6526, lon: -73.7562, population: 20201249 },
  { name: 'North Carolina', code: 'NC', country: 'United States', countryCode: 'US', lat: 35.7796, lon: -78.6382, population: 10439388 },
  { name: 'North Dakota', code: 'ND', country: 'United States', countryCode: 'US', lat: 46.8083, lon: -100.7837, population: 779094 },
  { name: 'Ohio', code: 'OH', country: 'United States', countryCode: 'US', lat: 39.9612, lon: -82.9988, population: 11799448 },
  { name: 'Oklahoma', code: 'OK', country: 'United States', countryCode: 'US', lat: 35.4676, lon: -97.5164, population: 3959353 },
  { name: 'Oregon', code: 'OR', country: 'United States', countryCode: 'US', lat: 44.9429, lon: -123.0351, population: 4237256 },
  { name: 'Pennsylvania', code: 'PA', country: 'United States', countryCode: 'US', lat: 40.2732, lon: -76.8867, population: 13002700 },
  { name: 'Rhode Island', code: 'RI', country: 'United States', countryCode: 'US', lat: 41.824, lon: -71.4128, population: 1097379 },
  { name: 'South Carolina', code: 'SC', country: 'United States', countryCode: 'US', lat: 34.0007, lon: -81.0348, population: 5118425 },
  { name: 'South Dakota', code: 'SD', country: 'United States', countryCode: 'US', lat: 44.3683, lon: -100.351, population: 886667 },
  { name: 'Tennessee', code: 'TN', country: 'United States', countryCode: 'US', lat: 36.1627, lon: -86.7816, population: 6910840 },
  { name: 'Texas', code: 'TX', country: 'United States', countryCode: 'US', lat: 30.2672, lon: -97.7431, population: 29145505 },
  { name: 'Utah', code: 'UT', country: 'United States', countryCode: 'US', lat: 40.7608, lon: -111.891, population: 3271616 },
  { name: 'Vermont', code: 'VT', country: 'United States', countryCode: 'US', lat: 44.2601, lon: -72.5754, population: 643077 },
  { name: 'Virginia', code: 'VA', country: 'United States', countryCode: 'US', lat: 37.5407, lon: -77.436, population: 8631393 },
  { name: 'Washington', code: 'WA', country: 'United States', countryCode: 'US', lat: 47.0379, lon: -122.9007, population: 7705281, alt: ['Washington State'] },
  { name: 'West Virginia', code: 'WV', country: 'United States', countryCode: 'US', lat: 38.3498, lon: -81.6326, population: 1793716 },
  { name: 'Wisconsin', code: 'WI', country: 'United States', countryCode: 'US', lat: 43.0731, lon: -89.4012, population: 5893718 },
  { name: 'Wyoming', code: 'WY', country: 'United States', countryCode: 'US', lat: 41.14, lon: -104.8202, population: 576851 },
  { name: 'District of Columbia', code: 'DC', country: 'United States', countryCode: 'US', lat: 38.9072, lon: -77.0369, population: 689545, alt: ['Washington DC', 'Washington D.C.'] },

  // Indonesia
  { name: 'Aceh', code: '', country: 'Indonesia', countryCode: 'ID', lat: 5.5483, lon: 95.3238, population: 5274871, alt: ['Nanggroe Aceh Darussalam'] },
  { name: 'Sumatera Utara', code: '', country: 'Indonesia', countryCode: 'ID', lat: 3.5952, lon: 98.6722, population: 14799461, alt: ['Sumatra Utara', 'North Sumatra'] },
  { name: 'Sumatera Barat', code: '', country: 'Indonesia', countryCode: 'ID', lat: -0.9471, lon: 100.4172, population: 5534752, alt: ['Sumatra Barat', 'West Sumatra'] },
  { name: 'Riau', code: '', country: 'Indonesia', countryCode: 'ID', lat: 0.5071, lon: 101.4478, population: 6394363 },
  { name: 'Kepulauan Riau', code: '', country: 'Indonesia', countryCode: 'ID', lat: 0.9186, lon: 104.4666, population: 2064306, alt: ['Kepri', 'Riau Islands'] },
  { name: 'Jambi', code: '', country: 'Indonesia', countryCode: 'ID', lat: -1.6101, lon: 103.6131, population: 3546909 },
  { name: 'Bengkulu', code: '', country: 'Indonesia', countryCode: 'ID', lat: -3.8004, lon: 102.2655, population: 2010670 },
  { name: 'Sumatera Selatan', code: '', country: 'Indonesia', countryCode: 'ID', lat: -2.9909, lon: 104.7565, population: 8467432, alt: ['Sumatra Selatan', 'Sumsel', 'South Sumatra'] },
  { name: 'Kepulauan Bangka Belitung', code: '', country: 'Indonesia', countryCode: 'ID', lat: -2.1316, lon: 106.1169, population: 1455178, alt: ['Bangka Belitung'] },
  { name: 'Lampung', code: '', country: 'Indonesia', countryCode: 'ID', lat: -5.4292, lon: 105.261, population: 9007848 },
  { name: 'Banten', code: '', country: 'Indonesia', countryCode: 'ID', lat: -6.1104, lon: 106.15, population: 11904998 },
  { name: 'DKI Jakarta', code: '', country: 'Indonesia', countryCode: 'ID', lat: -6.2088, lon: 106.8456, population: 10562088, alt: ['Jakarta'] },
  { name: 'Jawa Barat', code: '', country: 'Indonesia', countryCode: 'ID', lat: -6.9175, lon: 107.6191, population: 48274162, alt: ['Jabar', 'West Java'] },
  { name: 'Jawa Tengah', code: '', country: 'Indonesia', countryCode: 'ID', lat: -6.9667, lon: 110.4167, population: 36516035, alt: ['Jateng', 'Central Java'] },
  { name: 'DI Yogyakarta', code: '', country: 'Indonesia', countryCode: 'ID', lat: -7.7956, lon: 110.3695, population: 3668719, alt: ['Yogyakarta', 'Jogja', 'DIY'] },
  { name: 'Jawa Timur', code: '', country: 'Indonesia', countryCode: 'ID', lat: -7.2575, lon: 112.7521, population: 40665696, alt: ['Jatim', 'East Java'] },
  { name: 'Bali', code: '', country: 'Indonesia', countryCode: 'ID', lat: -8.6705, lon: 115.2126, population: 4317404 },
  { name: 'Nusa Tenggara Barat', code: '', country: 'Indonesia', countryCode: 'ID', lat: -8.5833, lon: 116.1167, population: 5320092, alt: ['NTB'] },
  { name: 'Nusa Tenggara Timur', code: '', country: 'Indonesia', countryCode: 'ID', lat: -10.1772, lon: 123.607, population: 5325665, alt: ['NTT'] },
  { name: 'Kalimantan Barat', code: '', country: 'Indonesia', countryCode: 'ID', lat: -0.0263, lon: 109.3425, population: 5414390, alt: ['Kalbar', 'West Kalimantan'] },
  { name: 'Kalimantan Tengah', code: '', country: 'Indonesia', countryCode: 'ID', lat: -2.208, lon: 113.9165, population: 2669971, alt: ['Kalteng', 'Central Kalimantan'] },
  { name: 'Kalimantan Selatan', code: '', country: 'Indonesia', countryCode: 'ID', lat: -3.3186, lon: 114.5944, population: 4073575, alt: ['Kalsel', 'South Kalimantan'] },
  { name: 'Kalimantan Timur', code: '', country: 'Indonesia', countryCode: 'ID', lat: -0.5022, lon: 117.1536, population: 3766039, alt: ['Kaltim', 'East Kalimantan'] },
  { name: 'Kalimantan Utara', code: '', country: 'Indonesia', countryCode: 'ID', lat: 2.8375, lon: 117.3667, population: 701784, alt: ['Kaltara', 'North Kalimantan'] },
  { name: 'Sulawesi Utara', code: '', country: 'Indonesia', countryCode: 'ID', lat: 1.4748, lon: 124.8421, population: 2621923, alt: ['Sulut', 'North Sulawesi'] },
  { name: 'Gorontalo', code: '', country: 'Indonesia', countryCode: 'ID', lat: 0.5435, lon: 123.0568, population: 1171681 },
  { name: 'Sulawesi Tengah', code: '', country: 'Indonesia', countryCode: 'ID', lat: -0.8917, lon: 119.8707, population: 2985191, alt: ['Sulteng', 'Central Sulawesi'] },
  { name: 'Sulawesi Barat', code: '', country: 'Indonesia', countryCode: 'ID', lat: -2.6748, lon: 118.8885, population: 1419424, alt: ['Sulbar', 'West Sulawesi'] },
  { name: 'Sulawesi Selatan', code: '', country: 'Indonesia', countryCode: 'ID', lat: -5.1477, lon: 119.4327, population: 9073509, alt: ['Sulsel', 'South Sulawesi'] },
  { name: 'Sulawesi Tenggara', code: '', country: 'Indonesia', countryCode: 'ID', lat: -3.945, lon: 122.4989, population: 2624625, alt: ['Sultra', 'Southeast Sulawesi'] },
  { name: 'Maluku', code: '', country: 'Indonesia', countryCode: 'ID', lat: -3.6954, lon: 128.1814, population: 1848923 },
  { name: 'Maluku Utara', code: '', country: 'Indonesia', countryCode: 'ID', lat: 0.7333, lon: 127.5833, population: 1282937, alt: ['Malut', 'North Maluku'] },
  { name: 'Papua', code: '', country: 'Indonesia', countryCode: 'ID', lat: -2.5916, lon: 140.669, population: 4303319 },
  { name: 'Papua Barat', code: '', country: 'Indonesia', countryCode: 'ID', lat: -0.8615, lon: 134.062, population: 1134114, alt: ['West Papua'] },
];

/** Keywords that only make sense as a country/region, never as a city. */
const REGION_HINTS = new Map([
  ['usa', 'US'], ['us', 'US'], ['u.s.', 'US'], ['u.s.a.', 'US'], ['united states', 'US'],
  ['amerika', 'US'], ['amerika serikat', 'US'],
  ['indonesia', 'ID'], ['indonesian', 'ID'],
]);

function matchRegionExact(query) {
  const raw = String(query || '').trim();
  const needle = normalize(raw);
  if (!needle) return null;
  // Two-letter codes ("AZ", "CA") only count when typed in capitals, so that
  // ordinary words ("in", "id", "me") are not hijacked by a state code.
  const wantsCode = /^[A-Z]{2}$/.test(raw);
  for (const region of REGIONS) {
    const names = [region.name, ...(region.alt || [])].filter(Boolean);
    if (names.some((value) => normalize(value) === needle)) return region;
    if (wantsCode && region.code === raw) return region;
    // "arizona, us" / "arizona usa" → the region plus a country hint.
    const base = normalize(region.name);
    if (needle.startsWith(`${base},`) || needle.startsWith(`${base} `)) {
      const rest = needle.slice(base.length).replace(/[,\s]+/g, ' ').trim();
      const hint = REGION_HINTS.get(rest);
      if (hint === region.countryCode) return region;
    }
  }
  return null;
}

/**
 * Turn a typed region name ("Arizona", "Jawa Barat", "Arizona, US") into a
 * ready-to-use place, or null when the query is not a region name.
 * @param {string} query
 */
export function matchRegion(query) {
  const region = matchRegionExact(query);
  if (!region) return null;
  return {
    id: `region-${normalize(region.name).replace(/[^a-z0-9]+/g, '-')}`,
    name: region.name,
    // The country is shown separately; repeating it here printed
    // "United States · United States" in the search list.
    region: '',
    country: region.country,
    countryCode: region.countryCode,
    lat: region.lat,
    lon: region.lon,
    timezone: '',
    population: region.population || 0,
    kind: 'region',
  };
}

const FEATURE_WEIGHT = {
  PPLC: 70, // national capital
  PPLA: 60, // regional capital
  ADM1: 90, // state / province
  PPLA2: 40,
  ADM2: 30,
  PPL: 10,
  PPLX: 0,
};

/**
 * Relevance score for one geocoder result. Exact names beat prefixes, big
 * places beat hamlets, and an entry that only matched by accident (no name,
 * region or country match at all) is pushed down.
 * @param {object} place
 * @param {string} query
 */
export function scorePlace(place, query) {
  if (!place) return -Infinity;
  const needle = normalize(query).trim();
  const name = normalize(place.name);
  const region = normalize(place.region);
  const country = normalize(place.country);

  let score = 0;
  if (name === needle) score += 500;
  else if (name.startsWith(needle)) score += 260;
  else if (name.split(/[^a-z0-9]+/).includes(needle)) score += 200;
  else if (name.includes(needle)) score += 120;
  else score -= 200;

  if (region && (region === needle || region.startsWith(needle))) score += 60;
  if (country && country === needle) score += 150;

  score += FEATURE_WEIGHT[place.featureCode] || 0;
  score += Math.min(160, Math.log10((place.population || 0) + 10) * 32);
  // A region entry flagged by kind wins over look-alike hamlets.
  if (place.kind === 'region') score += 120;
  return score;
}

/** Sort places by relevance for the typed query (stable for ties). */
export function rankPlaces(list, query) {
  return [...list].sort((a, b) => scorePlace(b, query) - scorePlace(a, query));
}

/**
 * Repair a place saved by an older build. "Arizona" used to resolve to a village
 * in El Salvador and stays that way in localStorage, so the wrong coordinates
 * survived every reload even after the search was fixed. If the saved name is a
 * region name from a different country, the region wins.
 * @param {object} place
 */
export function repairStoredPlace(place) {
  if (!place || typeof place !== 'object') return place;
  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lon)) return place;
  const region = matchRegion(place.name || '');
  if (!region) return place;
  if (place.countryCode && region.countryCode !== String(place.countryCode).toUpperCase()) {
    return region;
  }
  return place;
}

/** Great-circle distance in kilometres. */
/**
 * Nearest built-in city to the device's own time zone.
 *
 * The last resort on the location path, after the device and the connection
 * have both refused: a time zone pins a longitude (local noon is 12:00 at
 * offsetHours x 15 degrees), so the closest city on that meridian is a far
 * better answer than a dead end — and, unlike an IP lookup, it needs no network
 * at all. The caller labels it as an estimate.
 */
export function placeFromTimezone(locale = '') {
  const tag = (locale || (typeof navigator !== 'undefined' ? navigator.language : '') || '').toLowerCase();
  const country = (tag.split('-')[1] || '').toUpperCase();

  let timezone = '';
  let offsetHours = null;
  if (typeof Intl !== 'undefined') {
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      timezone = '';
    }
    if (timezone) {
      try {
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: timezone,
          timeZoneName: 'longOffset',
        }).formatToParts(new Date());
        const name = parts.find((part) => part.type === 'timeZoneName')?.value || '';
        const match = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
        if (match) {
          const hours = Number(match[2]) + Number(match[3] || 0) / 60;
          offsetHours = match[1] === '-' ? -hours : hours;
        }
      } catch {
        offsetHours = null;
      }
    }
  }
  if (offsetHours === null) offsetHours = -new Date().getTimezoneOffset() / 60;
  const meridian = offsetHours * 15;

  // The locale names a country; the time zone names a longitude. Use the
  // country only when it actually straddles that meridian, otherwise a device in
  // another country would be pulled back home.
  const pool = country ? PLACES.filter((place) => place.countryCode === country) : [];
  const gapTo = (place) => Math.abs(place.lon - meridian);
  // A device set to UTC says nothing about where it is; the biggest city of the
  // locale's country is then the least wrong answer.
  const generic = /^(Etc\/)?(UTC|GMT|Zulu)$/i.test(timezone) || offsetHours === 0;

  const poolFits = pool.length > 0 && Math.min(...pool.map(gapTo)) <= 20;
  const candidates = !generic && poolFits ? pool : PLACES;
  const scored = candidates
    .map((place) => ({ place, gap: gapTo(place) }))
    .sort((a, b) => a.gap - b.gap);

  // Several cities can sit on the same meridian (Jakarta and Palembang are 2
  // degrees apart); the bigger one is the better guess for "somewhere in this
  // time zone".
  const close = scored.filter((entry) => entry.gap <= scored[0].gap + 1.5);
  let best = close.reduce((a, b) => ((b.place.population || 0) > (a.place.population || 0) ? b : a));
  if (generic) {
    const scope = pool.length ? pool : PLACES;
    best = { place: scope.reduce((a, b) => ((b.population || 0) > (a.population || 0) ? b : a)), gap: 0 };
  }

  return {
    ...best.place,
    id: `tz-${timezone || offsetHours}`,
    timezone,
    approximate: true,
    approximateSource: 'timezone',
  };
}

export function haversineKm(a, b) {
  if (!a || !b) return Infinity;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Nearby cities from the offline list — the fallback when the map services are
 * unreachable. Always returns the closest matches, sorted by distance.
 */
export function nearbyPlaces(lat, lon, radiusKm = 500, limit = 6) {
  const origin = { lat, lon };
  return PLACES
    .map((place) => ({ ...place, distanceKm: haversineKm(origin, place) }))
    .filter((place) => place.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}
