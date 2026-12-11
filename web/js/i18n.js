/**
 * i18n — Indonesian (default) and English.
 *
 * The emulator was originally English-only; every broadcast string is now
 * routed through this dictionary so the whole "Local on the 8s" sequence can
 * run in Bahasa Indonesia.
 */

export const LANGS = ['id', 'en'];
export const DEFAULT_LANG = 'id';

const STRINGS = {
  id: {
    'app.title': 'IntelliStar · Local on the 8s',

    /* Setup screen */
    'setup.subtitle':
      'Emulator prakiraan cuaca lokal dengan data cuaca terkini untuk lokasi mana pun di dunia.',
    'setup.locationLabel': 'Lokasi',
    'setup.locationPlaceholder': 'Cari kota, kecamatan, atau lat,lon…',
    'setup.geo': 'Lokasi saya',
    'setup.language': 'Bahasa',
    'setup.units': 'Satuan',
    'setup.flavor': 'Durasi tayangan',
    'setup.duration': 'Panjang tayangan',
    'duration.auto': 'Bawaan',
    'duration.60': '60 detik',
    'duration.90': '90 detik',
    'duration.120': '120 detik',
    'setup.ldl': 'Garis data bawah (LDL)',
    'ldl.both': 'Crawl + observasi',
    'ldl.obs': 'Observasi saja',
    'ldl.crawl': 'Crawl saja',
    'ldl.off': 'Mati',
    'ldl.temp': 'Suhu',
    'ldl.feels': 'Terasa',
    'ldl.humidity': 'Lembap',
    'ldl.dew': 'Titik embun',
    'ldl.wind': 'Angin',
    'ldl.gusts': 'Hembusan',
    'ldl.pressure': 'Tekanan',
    'ldl.visibility': 'Jarak pandang',
    'setup.audio': 'Audio',
    'setup.music': 'Musik latar',
    'setup.tts': 'Narasi suara',
    'tts.off': 'Mati',
    'tts.id': 'Indonesia',
    'tts.enUS': 'English (US) · James',
    'tts.enGB': 'English (UK)',
    'tts.easHint': 'English (US) memakai suara [VT] James dari layanan TTS EAS Tools (batas 50 permintaan/hari; audio disimpan selama tayangan).',
    'tts.greeting': 'Ini cuaca Anda di {place}.',
    'tts.current':
      'Saat ini {condition}, suhu {temp} derajat, terasa seperti {feels} derajat. Kelembapan {humidity} persen. Angin {wind}.',
    'tts.outlook': 'Berikut pandangan tujuh hari ke depan untuk {place}.',
    'tts.radar': 'Radar curah hujan dua jam terakhir.',
    'tts.radarZoom': 'Perbesaran radar di sekitar lokasi Anda.',
    'tts.alert': 'Peringatan cuaca: {event}. {headline}',
    'tts.almanac':
      'Almanak hari ini: matahari terbit {sunrise}, terbenam {sunset}, panjang siang {daylight}. Tertinggi {high}, terendah {low}.',
    'tts.air': 'Kualitas udara {category}, indeks {aqi}. Polutan utama {primary}.',
    'tts.airUnavailable': 'Data kualitas udara belum tersedia untuk lokasi ini.',
    'perf.autoLite':
      'Mode ringan diaktifkan otomatis karena perangkat ini tersendat. Bisa dimatikan di Opsi lanjutan.',
    'tts.unavailable':
      'Narasi suara tidak tersedia saat ini. Layanan suara tidak merespons.',
    'setup.advanced': 'Opsi lanjutan',
    'setup.greeting': 'Teks sapaan',
    'setup.crawl': 'Teks berjalan (crawl)',
    'setup.loop': 'Ulangi terus-menerus',
    'setup.start': 'Mulai tayangan',
    'setup.dataCredit': 'Data cuaca oleh Open-Meteo',
    'setup.disclaimer': 'Proyek penggemar, tidak berafiliasi dengan The Weather Channel',
    'setup.searching': 'Mencari lokasi…',
    'setup.noResults': 'Lokasi tidak ditemukan. Coba nama kota lain atau "lat,lon".',
    'setup.searchError': 'Pencarian gagal. Periksa koneksi internet Anda.',
    'setup.geoBusy': 'Mendapatkan lokasi Anda…',
    'setup.geoDenied': 'Izin lokasi ditolak. Silakan cari kota secara manual.',
    'setup.geoUnsupported': 'Perangkat ini tidak mendukung geolokasi.',
    'setup.geoError': 'Lokasi tidak dapat ditentukan. Coba lagi.',
    'setup.geoIframe':
      'Pratinjau ini berjalan di dalam iframe, jadi peramban memblokir lokasi. Buka di tab baru untuk mengizinkannya, atau cari kota secara manual.',
    'setup.geoBlocked':
      'Peramban masih memblokir lokasi untuk situs ini. Izinkan akses lokasi di pengaturan situs, lalu coba lagi.',
    'setup.openNewTab': 'Buka di tab baru',
    'setup.selected': 'Lokasi dipilih',
    'setup.ready': 'SIAP',
    'setup.searchHint':
      'Ketik nama kota, kecamatan, kode pos, atau koordinat lat,lon — berlaku untuk seluruh dunia.',
    'setup.lite': 'Mode ringan',
    'setup.liteHint':
      'Matikan animasi latar, blur, dan bayangan agar tetap lancar di perangkat lama.',
    'setup.loading': 'Mengambil data cuaca…',
    'setup.loadError': 'Data cuaca tidak dapat diambil. Periksa koneksi lalu coba lagi.',
    'setup.startError': 'Tidak dapat memulai tayangan.',
    'setup.demo': 'Data contoh dipakai karena layanan cuaca tidak dapat dijangkau.',
    'setup.quick': 'Cepat pilih:',

    /* Flavors (renderE-style presentation products) */
    'flavor.auto': 'Otomatis (siang/malam)',
    'flavor.full': 'Lengkap',
    'flavor.compact': 'Ringkas',
    'flavor.storm': 'Fokus badai',

    /* Greeting */
    'greeting.hello': 'HALO',
    'greeting.default': 'Ini cuaca Anda',

    /* Timeline */
    'timeline.now': 'Sekarang',
    'timeline.radar': 'Radar',
    'timeline.today': 'Hari Ini',
    'timeline.tonight': 'Malam Ini',
    'timeline.tomorrow': 'Besok',
    'timeline.tomorrowNight': 'Besok Malam',
    'timeline.outlook': '7 Hari',
    'timeline.almanac': 'Almanak',
    'timeline.air': 'Udara',
    'timeline.radarZoom': 'Radar Detail',
    'timeline.alert': 'Peringatan',

    /* Pages */
    'page.now': 'Sekarang',
    'page.forecast': 'Prakiraan',
    'page.today': 'Hari Ini',
    'page.tonight': 'Malam Ini',
    'page.tomorrow': 'Besok',
    'page.tomorrowNight': 'Besok Malam',
    'page.outlook': 'Prakiraan 7 Hari',
    'page.regional': 'Peta Regional',
    'timeline.regional': 'Regional',
    'regional.unavailable': 'Peta regional membutuhkan koneksi internet.',
    'page.almanac': 'Almanak',
    'page.air': 'Kualitas Udara',
    'almanac.sunrise': 'Matahari terbit',
    'almanac.sunset': 'Matahari terbenam',
    'almanac.daylight': 'Panjang siang',
    'almanac.high': 'Tertinggi hari ini',
    'almanac.low': 'Terendah hari ini',
    'almanac.uv': 'Indeks UV',
    'uv.low': 'Rendah',
    'uv.moderate': 'Sedang',
    'uv.high': 'Tinggi',
    'uv.veryHigh': 'Sangat tinggi',
    'uv.extreme': 'Ekstrem',
    'uv.unknown': '—',
    'aqi.good': 'Baik',
    'aqi.moderate': 'Sedang',
    'aqi.usg': 'Tidak sehat bagi kelompok sensitif',
    'aqi.unhealthy': 'Tidak sehat',
    'aqi.veryUnhealthy': 'Sangat tidak sehat',
    'aqi.hazardous': 'Berbahaya',
    'aqi.unknown': 'Tidak tersedia',
    'unit.ugm3': 'µg/m³',
    'air.primary': 'Polutan utama',
    'air.source': 'Sumber: Open-Meteo · skala AQI (US EPA)',
    'air.unavailable': 'Data kualitas udara tidak tersedia',
    'radar.light': 'ringan',
    'radar.heavy': 'lebat',
    'page.radar': 'Radar 2 Jam',
    'page.radarZoom': 'Radar 2 Jam · Diperbesar',
    'page.alertSingle': 'Peringatan Cuaca',
    'page.alertMultiple': 'Peringatan Cuaca',

    /* Current conditions */
    'cc.visibility': 'JARAK PANDANG',
    'cc.wind': 'ANGIN',
    'cc.humidity': 'KELEMBAPAN',
    'cc.gusts': 'HEMBUSAN',
    'cc.dewpoint': 'TITIK EMBUN',
    'cc.feelslike': 'TERASA',
    'cc.pressure': 'TEKANAN',
    'cc.none': 'TIDAK ADA',

    /* Units */
    'unit.kmh': 'km/jam',
    'unit.mph': 'mph',
    'unit.km': 'km',
    'unit.miles': 'mil',
    'unit.hpa': 'hPa',
    'unit.inhg': 'inHg',
    'unit.celsius': '°C',
    'unit.fahrenheit': '°F',
    'unit.metricToggle': '°C · km/jam',
    'unit.imperialToggle': '°F · mph',

    /* Forecast */
    'precip.chance': '{p}% peluang hujan',
    'precip.chance.short': '{p}% hujan',
    'narrative.today':
      'Hari ini di {place}, cuaca diperkirakan {condition}. Suhu tertinggi sekitar {max} dengan peluang hujan {pop} persen.',
    'narrative.today.wind': 'Angin bertiup dari {dir} dengan kecepatan {wind}.',
    'narrative.tonight':
      'Malam ini cuaca diperkirakan {condition}. Suhu turun hingga sekitar {min} dengan peluang hujan {pop} persen.',
    'narrative.tomorrow':
      'Besok cuaca diperkirakan {condition}. Suhu berkisar antara {min} hingga {max}, dengan peluang hujan {pop} persen.',
    'narrative.tomorrowNight':
      'Besok malam cuaca diperkirakan {condition}. Suhu sekitar {min} dengan peluang hujan {pop} persen.',
    'narrative.generic':
      'Cuaca diperkirakan {condition} dengan suhu tertinggi {max} dan terendah {min}. Peluang hujan {pop} persen.',

    /* Days */
    'day.0': 'MIN',
    'day.1': 'SEN',
    'day.2': 'SEL',
    'day.3': 'RAB',
    'day.4': 'KAM',
    'day.5': 'JUM',
    'day.6': 'SAB',

    /* Wind directions */
    'dir.N': 'U',
    'dir.NE': 'TL',
    'dir.E': 'T',
    'dir.SE': 'TG',
    'dir.S': 'S',
    'dir.SW': 'BD',
    'dir.W': 'B',
    'dir.NW': 'BL',

    /* Radar */
    'radar.loading': 'Memuat radar…',
    'radar.unavailable': 'Radar membutuhkan koneksi internet. Prakiraan cuaca tetap dapat ditampilkan.',
    'radar.statusUnavailable': 'Radar tidak tersedia',
    'radar.frame': 'Radar · {time}',
    'radar.attribution': 'Radar: RainViewer · Peta: OpenStreetMap/CARTO',

    /* Alerts */
    'alert.single': 'Peringatan Cuaca',
    'alert.multiple': 'Peringatan Cuaca',
    'alert.until': 'Berlaku hingga {time}',
    'alert.none': 'Tidak ada peringatan cuaca aktif untuk lokasi ini.',

    /* Endings */
    'ending.amazing': '#ItsAmazingOutThere',
    'ending.updated': 'Tetap pantau cuaca',
    'ending.updated.long': 'Untuk informasi lebih lanjut, tetap di sini',

    /* Runtime */
    'run.hint': 'F layar penuh · S pengaturan · M musik',
    'run.loopOn': 'Pengulangan diaktifkan',
    'run.loopOff': 'Pengulangan dimatikan',
    'run.demoBadge': 'MODE DEMO · DATA CONTOH',
    'run.liveBadge': 'DATA LANGSUNG',
    'run.paused': 'Tayangan dijeda',
    'run.resumed': 'Tayangan dilanjutkan',

    /* Crawl */
    'crawl.default':
      'Terima kasih telah menyaksikan prakiraan cuaca lokal Anda. Data cuaca bersumber dari Open-Meteo dan diperbarui setiap beberapa menit. Emulator ini dibuat untuk tujuan edukasi dan penggemar. Tekan tombol F untuk layar penuh, S untuk membuka pengaturan, dan M untuk menyalakan atau mematikan musik.',

    /* Conditions (WMO) */
    'wx.0': 'Cerah',
    'wx.1': 'Cerah Berawan',
    'wx.2': 'Berawan Sebagian',
    'wx.3': 'Mendung',
    'wx.45': 'Berkabut',
    'wx.48': 'Kabut Beku',
    'wx.51': 'Gerimis Ringan',
    'wx.53': 'Gerimis',
    'wx.55': 'Gerimis Lebat',
    'wx.56': 'Gerimis Beku',
    'wx.57': 'Gerimis Beku Lebat',
    'wx.61': 'Hujan Ringan',
    'wx.63': 'Hujan',
    'wx.65': 'Hujan Lebat',
    'wx.66': 'Hujan Beku',
    'wx.67': 'Hujan Beku Lebat',
    'wx.71': 'Salju Ringan',
    'wx.73': 'Salju',
    'wx.75': 'Salju Lebat',
    'wx.77': 'Butiran Salju',
    'wx.80': 'Hujan Lokal Ringan',
    'wx.81': 'Hujan Lokal',
    'wx.82': 'Hujan Lokal Lebat',
    'wx.85': 'Hujan Salju Ringan',
    'wx.86': 'Hujan Salju Lebat',
    'wx.95': 'Hujan Petir',
    'wx.96': 'Hujan Petir dan Es',
    'wx.99': 'Hujan Petir dan Es Lebat',
    'wxs.0': 'Cerah',
    'wxs.1': 'Cerah',
    'wxs.2': 'Berawan',
    'wxs.3': 'Mendung',
    'wxs.45': 'Kabut',
    'wxs.48': 'Kabut',
    'wxs.51': 'Gerimis',
    'wxs.53': 'Gerimis',
    'wxs.55': 'Gerimis',
    'wxs.56': 'Gerimis Beku',
    'wxs.57': 'Gerimis Beku',
    'wxs.61': 'Hujan',
    'wxs.63': 'Hujan',
    'wxs.65': 'Hujan Lebat',
    'wxs.66': 'Hujan Beku',
    'wxs.67': 'Hujan Beku',
    'wxs.71': 'Salju',
    'wxs.73': 'Salju',
    'wxs.75': 'Salju Lebat',
    'wxs.77': 'Butiran Salju',
    'wxs.80': 'Hujan Lokal',
    'wxs.81': 'Hujan Lokal',
    'wxs.82': 'Hujan Lokal',
    'wxs.85': 'Hujan Salju',
    'wxs.86': 'Hujan Salju',
    'wxs.95': 'Hujan Petir',
    'wxs.96': 'Petir + Es',
    'wxs.99': 'Petir + Es',
    'wx.na': 'Tidak Tersedia',
  },

  en: {
    'app.title': 'IntelliStar · Local on the 8s',

    'setup.subtitle':
      'A local forecast emulator with live weather data for any place on Earth.',
    'setup.locationLabel': 'Location',
    'setup.locationPlaceholder': 'Search a city, district, or lat,lon…',
    'setup.geo': 'My location',
    'setup.language': 'Language',
    'setup.units': 'Units',
    'setup.flavor': 'Presentation',
    'setup.duration': 'Show length',
    'duration.auto': 'Default',
    'duration.60': '60 seconds',
    'duration.90': '90 seconds',
    'duration.120': '120 seconds',
    'setup.ldl': 'Lower display line (LDL)',
    'ldl.both': 'Crawl + observations',
    'ldl.obs': 'Observations only',
    'ldl.crawl': 'Crawl only',
    'ldl.off': 'Off',
    'ldl.temp': 'Temp',
    'ldl.feels': 'Feels',
    'ldl.humidity': 'Humidity',
    'ldl.dew': 'Dew point',
    'ldl.wind': 'Wind',
    'ldl.gusts': 'Gusts',
    'ldl.pressure': 'Pressure',
    'ldl.visibility': 'Visibility',
    'setup.audio': 'Audio',
    'setup.music': 'Background music',
    'setup.tts': 'Voice narration',
    'tts.off': 'Off',
    'tts.id': 'Indonesian',
    'tts.enUS': 'English (US) · James',
    'tts.enGB': 'English (UK)',
    'tts.easHint': 'English (US) uses the [VT] James voice from the EAS Tools TTS service (50 requests/day; rendered audio is reused for the session).',
    'tts.greeting': 'Here is your weather for {place}.',
    'tts.current':
      'Right now: {condition}, {temp} degrees, feels like {feels}. Humidity {humidity} percent. Wind {wind}.',
    'tts.outlook': 'Here is the seven day outlook for {place}.',
    'tts.radar': 'Radar for the past two hours.',
    'tts.radarZoom': 'A closer look at the radar around your location.',
    'tts.alert': 'Weather alert: {event}. {headline}',
    'tts.almanac':
      "Today's almanac: sunrise at {sunrise}, sunset at {sunset}, {daylight} of daylight. High {high}, low {low}.",
    'tts.air': 'Air quality is {category}, index {aqi}. Main pollutant {primary}.',
    'tts.airUnavailable': 'Air quality data is not available for this location yet.',
    'perf.autoLite':
      'Lite mode turned itself on because this device was dropping frames. You can switch it off in Advanced options.',
    'tts.unavailable': 'Voice narration is unavailable right now. The voice service did not respond.',
    'setup.advanced': 'Advanced options',
    'setup.greeting': 'Greeting text',
    'setup.crawl': 'Crawl text',
    'setup.loop': 'Loop continuously',
    'setup.start': 'Start broadcast',
    'setup.dataCredit': 'Weather data by Open-Meteo',
    'setup.disclaimer': 'Fan project, not affiliated with The Weather Channel',
    'setup.searching': 'Searching…',
    'setup.noResults': 'Location not found. Try another city name or "lat,lon".',
    'setup.searchError': 'Search failed. Check your internet connection.',
    'setup.geoBusy': 'Getting your location…',
    'setup.geoDenied': 'Location permission denied. Search for a city instead.',
    'setup.geoUnsupported': 'This device does not support geolocation.',
    'setup.geoError': 'Could not determine your location. Please try again.',
    'setup.geoIframe':
      'This preview runs inside an iframe, so the browser blocks location access. Open it in a new tab to allow it, or search for a city instead.',
    'setup.geoBlocked':
      'The browser is still blocking location for this site. Allow location access in the site settings, then try again.',
    'setup.openNewTab': 'Open in a new tab',
    'setup.selected': 'Selected location',
    'setup.ready': 'READY',
    'setup.searchHint':
      'Type a city, district, postal code or lat,lon coordinates — works anywhere on Earth.',
    'setup.lite': 'Lite mode',
    'setup.liteHint':
      'Disables background animation, blur and shadows so older devices stay smooth.',
    'setup.loading': 'Fetching weather data…',
    'setup.loadError': 'Weather data could not be fetched. Check your connection and try again.',
    'setup.startError': 'Could not start the broadcast.',
    'setup.demo': 'Sample data is being used because the weather service is unreachable.',
    'setup.quick': 'Quick pick:',

    'flavor.auto': 'Automatic (day/night)',
    'flavor.full': 'Full',
    'flavor.compact': 'Compact',
    'flavor.storm': 'Storm focus',

    'greeting.hello': 'HELLO',
    'greeting.default': 'This is your weather',

    'timeline.now': 'Now',
    'timeline.radar': 'Radar',
    'timeline.today': 'Today',
    'timeline.tonight': 'Tonight',
    'timeline.tomorrow': 'Tomorrow',
    'timeline.tomorrowNight': 'Tomorrow Night',
    'timeline.outlook': '7 Day',
    'timeline.almanac': 'Almanac',
    'timeline.air': 'Air',
    'timeline.radarZoom': 'Zoom Radar',
    'timeline.alert': 'Alert',

    'page.now': 'Now',
    'page.forecast': 'Forecast',
    'page.today': 'Today',
    'page.tonight': 'Tonight',
    'page.tomorrow': 'Tomorrow',
    'page.tomorrowNight': 'Tomorrow Night',
    'page.outlook': '7 Day Forecast',
    'page.regional': 'Regional Map',
    'timeline.regional': 'Regional',
    'regional.unavailable': 'The regional map needs an internet connection.',
    'page.almanac': 'Almanac',
    'page.air': 'Air Quality',
    'almanac.sunrise': 'Sunrise',
    'almanac.sunset': 'Sunset',
    'almanac.daylight': 'Daylight',
    'almanac.high': "Today's high",
    'almanac.low': "Today's low",
    'almanac.uv': 'UV index',
    'uv.low': 'Low',
    'uv.moderate': 'Moderate',
    'uv.high': 'High',
    'uv.veryHigh': 'Very high',
    'uv.extreme': 'Extreme',
    'uv.unknown': '—',
    'aqi.good': 'Good',
    'aqi.moderate': 'Moderate',
    'aqi.usg': 'Unhealthy for sensitive groups',
    'aqi.unhealthy': 'Unhealthy',
    'aqi.veryUnhealthy': 'Very unhealthy',
    'aqi.hazardous': 'Hazardous',
    'aqi.unknown': 'Unavailable',
    'unit.ugm3': 'µg/m³',
    'air.primary': 'Main pollutant',
    'air.source': 'Source: Open-Meteo · AQI scale (US EPA)',
    'air.unavailable': 'Air quality data unavailable',
    'radar.light': 'light',
    'radar.heavy': 'heavy',
    'page.radar': '2 Hour Radar',
    'page.radarZoom': '2 Hour Radar · Zoomed',
    'page.alertSingle': 'Weather Alert',
    'page.alertMultiple': 'Weather Alerts',

    'cc.visibility': 'VISIBILITY',
    'cc.wind': 'WIND',
    'cc.humidity': 'HUMIDITY',
    'cc.gusts': 'GUSTS',
    'cc.dewpoint': 'DEW POINT',
    'cc.feelslike': 'FEELS LIKE',
    'cc.pressure': 'PRESSURE',
    'cc.none': 'NONE',

    'unit.kmh': 'km/h',
    'unit.mph': 'mph',
    'unit.km': 'km',
    'unit.miles': 'miles',
    'unit.hpa': 'hPa',
    'unit.inhg': 'inHg',
    'unit.celsius': '°C',
    'unit.fahrenheit': '°F',
    'unit.metricToggle': '°C · km/h',
    'unit.imperialToggle': '°F · mph',

    'precip.chance': '{p}% chance of rain',
    'precip.chance.short': '{p}% rain',
    'narrative.today':
      'Today in {place}, expect {condition}. Highs near {max} with a {pop} percent chance of rain.',
    'narrative.today.wind': 'Winds from the {dir} at {wind}.',
    'narrative.tonight':
      'Tonight expect {condition}. Lows near {min} with a {pop} percent chance of rain.',
    'narrative.tomorrow':
      'Tomorrow expect {condition}. Temperatures between {min} and {max}, with a {pop} percent chance of rain.',
    'narrative.tomorrowNight':
      'Tomorrow night expect {condition}. Lows near {min} with a {pop} percent chance of rain.',
    'narrative.generic':
      'Expect {condition} with highs of {max} and lows of {min}. Chance of rain {pop} percent.',

    'day.0': 'SUN',
    'day.1': 'MON',
    'day.2': 'TUE',
    'day.3': 'WED',
    'day.4': 'THU',
    'day.5': 'FRI',
    'day.6': 'SAT',

    'dir.N': 'N',
    'dir.NE': 'NE',
    'dir.E': 'E',
    'dir.SE': 'SE',
    'dir.S': 'S',
    'dir.SW': 'SW',
    'dir.W': 'W',
    'dir.NW': 'NW',

    'radar.loading': 'Loading radar…',
    'radar.unavailable': 'Radar needs an internet connection. The forecast pages still work.',
    'radar.statusUnavailable': 'Radar unavailable',
    'radar.frame': 'Radar · {time}',
    'radar.attribution': 'Radar: RainViewer · Map: OpenStreetMap/CARTO',

    'alert.single': 'Weather Alert',
    'alert.multiple': 'Weather Alerts',
    'alert.until': 'In effect until {time}',
    'alert.none': 'No active weather alerts for this location.',

    'ending.amazing': '#ItsAmazingOutThere',
    'ending.updated': 'Stay weather aware',
    'ending.updated.long': 'For more information, stay on',

    'run.hint': 'F fullscreen · S settings · M music',
    'run.loopOn': 'Looping enabled',
    'run.loopOff': 'Looping disabled',
    'run.demoBadge': 'DEMO MODE · SAMPLE DATA',
    'run.liveBadge': 'LIVE DATA',
    'run.paused': 'Playback paused',
    'run.resumed': 'Playback resumed',

    'crawl.default':
      'Thank you for watching your local forecast. Weather data is provided by Open-Meteo and refreshed every few minutes. This emulator is a fan project for educational use. Press F for fullscreen, S for settings, and M to toggle music.',

    'wx.0': 'Clear',
    'wx.1': 'Mostly Clear',
    'wx.2': 'Partly Cloudy',
    'wx.3': 'Overcast',
    'wx.45': 'Fog',
    'wx.48': 'Freezing Fog',
    'wx.51': 'Light Drizzle',
    'wx.53': 'Drizzle',
    'wx.55': 'Heavy Drizzle',
    'wx.56': 'Freezing Drizzle',
    'wx.57': 'Heavy Freezing Drizzle',
    'wx.61': 'Light Rain',
    'wx.63': 'Rain',
    'wx.65': 'Heavy Rain',
    'wx.66': 'Freezing Rain',
    'wx.67': 'Heavy Freezing Rain',
    'wx.71': 'Light Snow',
    'wx.73': 'Snow',
    'wx.75': 'Heavy Snow',
    'wx.77': 'Snow Grains',
    'wx.80': 'Light Rain Showers',
    'wx.81': 'Rain Showers',
    'wx.82': 'Heavy Rain Showers',
    'wx.85': 'Light Snow Showers',
    'wx.86': 'Heavy Snow Showers',
    'wx.95': 'Thunderstorms',
    'wx.96': 'Thunderstorms with Hail',
    'wx.99': 'Severe Thunderstorms with Hail',
    'wxs.0': 'Clear',
    'wxs.1': 'Mostly Clear',
    'wxs.2': 'Partly Cloudy',
    'wxs.3': 'Cloudy',
    'wxs.45': 'Fog',
    'wxs.48': 'Freezing Fog',
    'wxs.51': 'Drizzle',
    'wxs.53': 'Drizzle',
    'wxs.55': 'Drizzle',
    'wxs.56': 'Frz Drizzle',
    'wxs.57': 'Frz Drizzle',
    'wxs.61': 'Light Rain',
    'wxs.63': 'Rain',
    'wxs.65': 'Heavy Rain',
    'wxs.66': 'Frz Rain',
    'wxs.67': 'Frz Rain',
    'wxs.71': 'Light Snow',
    'wxs.73': 'Snow',
    'wxs.75': 'Heavy Snow',
    'wxs.77': 'Snow Grains',
    'wxs.80': 'Showers',
    'wxs.81': 'Showers',
    'wxs.82': 'Showers',
    'wxs.85': 'Snow Showers',
    'wxs.86': 'Snow Showers',
    'wxs.95': 'Storms',
    'wxs.96': 'Storms + Hail',
    'wxs.99': 'Storms + Hail',
    'wx.na': 'Not Available',
  },
};

export function t(lang, key, vars) {
  const table = STRINGS[lang] || STRINGS[DEFAULT_LANG];
  let text = table[key];
  if (text === undefined) text = STRINGS.en[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

export function normalizeLang(lang) {
  return LANGS.includes(lang) ? lang : DEFAULT_LANG;
}

/** Apply translations to elements carrying data-i18n / data-i18n-attr. */
export function applyTranslations(root, lang) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(lang, el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    for (const pair of el.dataset.i18nAttr.split(',')) {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (attr && key) el.setAttribute(attr, t(lang, key));
    }
  });
  document.documentElement.lang = lang;
  document.title = t(lang, 'app.title');
}
