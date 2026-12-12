# Arsitektur IntelliStar

Dokumen ini menjelaskan bagaimana emulator bekerja, bagaimana dua proyek
sumber digabungkan, dan di mana bagian-bagian penting berada.

---

## 1. Prinsip

1. **Tanpa dependensi server.** Semua kode Python memakai pustaka standar.
   Front-end memakai modul ES dan Leaflet yang sudah di-vendor.
2. **Data global, bukan khusus AS.** Open-Meteo dipakai untuk prakiraan dan
   geocoding di seluruh dunia; radar memakai RainViewer yang juga global.
3. **Selalu bisa diputar.** Jika internet mati, generator demo deterministik
   menghasilkan data yang bentuknya identik dengan Open-Meteo, sehingga seluruh
   halaman tetap dapat diuji dan ditonton.
4. **Logika murni dapat diuji.** Perhitungan cuaca, terjemahan, flavor dan
   generator demo tidak menyentuh DOM maupun jaringan.
5. **Kredit jelas.** Aset visual berasal dari intellistar-emulator (MIT);
   model presentasi dari renderE; data dari layanan publik.

---

## 1a. Anggaran performa (perangkat lama)

Tayangan digambar pada kanvas tetap 1920×1080 yang diskalakan dengan
`transform: scale()`. Supaya tetap lancar di perangkat lama:

- **Mode ringan** (`html.lite`, lihat `web/js/perf.js` + `web/css/lite.css`)
  aktif otomatis bila perangkat melaporkan ≤ 4 core, RAM ≤ 4 GB,
  `prefers-reduced-motion`, atau Data Saver. Efek yang dimatikan: animasi awan
  dan hujan, `filter: blur()`, bayangan besar, transisi panjang, dan angka
  yang menghitung naik pada halaman *Now*.
- **Leaflet dimuat saat dibutuhkan** (`radar.js` menyuntikkan skrip pada
  halaman radar pertama), jadi layar setup tidak menunggu 140 KB JavaScript.
- **Kanvas siaran disembunyikan** (`body.setup-open #render-frame`) selama
  layar setup terbuka agar tidak ikut dikomposit.
- **Tidak ada `backdrop-filter`** di panel konten; dulu ini repaint termahal
  di halaman.
- **Font siaran memakai `font-display: swap`** sehingga teks tidak pernah
  hilang menunggu Akko Pro selesai diunduh.
- **Transisi halaman, timeline, dan progress bar memakai `transform`**, bukan
  `left`/`top`/`width`. Animasi properti layout memaksa perhitungan ulang tata
  letak seluruh panel 1235×590 pada setiap frame — penyebab utama tersendat di
  perangkat lama. `#progressbar` sekarang `scaleX()`, bukan perubahan `width`.

## 1c. Narasi suara (TTS)

`web/js/tts.js` memisahkan tiga hal:

1. **Pemecahan teks** (`chunkText`) — endpoint hanya merender ~200 karakter per
   permintaan, jadi teks dipecah per kalimat, lalu per klausa, lalu per kata.
   Fungsi ini murni dan diuji unit.
2. **Skrip per halaman** (`narrationFor`) — memilih kalimat yang tepat untuk
   Now / Hari Ini / Malam Ini / Besok / 7 Hari / Radar / alert. Bila bahasa
   suara berbeda dari bahasa antarmuka, `app.js` membangun view model kedua
   lewat `buildViewModel(raw, { lang })` supaya teks yang diucapkan tetap benar.
3. **Antrean pemutaran** (`Speech`) — membuat `<audio>` dari endpoint TTS publik
   Google Translate (`tl=id`, `en-GB`) atau dari layanan EAS Tools untuk
   `en-US`, memutar potongan berurutan, dan
   membatalkannya saat tayangan dihentikan. Tidak memakai `speechSynthesis`
   sehingga suara tidak bergantung pada TTS perangkat. Musik dikecilkan
   (`Music.duck`) selama narasi berbicara; `cancel()` selalu melepas duck
   supaya musik tidak ikut senyap setelahnya.
4. **Durasi tayang mengikuti narasi** — `speak()` mengembalikan promise yang
   selesai saat potongan terakhir habis diputar. Halaman **ditunggu sampai suara
   benar-benar selesai**; satu-satunya batas adalah pengaman 30 detik untuk
   potongan yang macet (`chunkTimeoutMs` 20 detik per potongan). Perkiraan
   durasi memakai `Speech.estimate()`: angka bawaan 12 karakter/detik + 0,9
   detik latensi, lalu **diukur dari pemutaran nyata** (`learn()`, EWMA) sehingga
   suara lambat otomatis memperpanjang tayang halaman berikutnya. Sebelumnya
   `speech.cancel()` dipanggil tepat di batas halaman sehingga kalimat terakhir
   selalu terpotong.
5. **Tahan gangguan** — potongan berikutnya di-*prefetch* saat potongan sekarang
   diputar (mengurangi jeda antar-permintaan), dan satu potongan yang gagal
   (403/koneksi putus) tidak lagi membungkam sisa skrip: hanya potongan itu yang
   dilewati. Bila potongan pertama gagal, layanan dianggap tidak tersedia dan
   tayangan lanjut tanpa suara.

**English (US) memakai suara [VT] James (EAS Tools).** Sumbernya bukan Google
tetapi layanan komunitas `wagspuzzle.space/tools/eas-tts/` (didokumentasikan di
<https://eas.tools/tts-docs.html>). Kontraknya:

- `POST index.php?handler=toolkit` dengan form `text`, `voice=james`,
  `useOverrideTZ=UTC`.
- Jawaban bisa berupa audio langsung **atau** halaman HTML berisi
  `id="downloadlink"><a href="…">`; tautan itu yang diunduh. Bila ada
  `<span id="jsonErrorMsg">`, isinya dipakai sebagai pesan galat.
- VoiceText membaca `<…>` dan `&` sebagai markup, jadi `easText()` membersihkan
  teks lebih dulu.
- Layanan membatasi **50 permintaan berhasil per IP per hari**, karena itu:
  potongan untuk voice ini dibuat panjang (`EAS_TTS.chunkLimit` 560 karakter,
  praktis satu halaman = satu permintaan), hasil render disimpan sebagai blob
  URL di `easCache` (maksimal 24 potongan, yang terlama di-`revoke`), dan
  halaman berikutnya di-*prefetch* (`prefetchNarration`) saat halaman sekarang
  diputar.
- **Jalur permintaan:** proxy lokal `/api/tts` (server.py) lebih dulu — ia juga
  menyimpan cache 8 jam sehingga kuota harian tidak habis dan audio tetap ada
  walau header CORS berubah. Bila proxy tidak ada (GitHub Pages → 404),
  percobaan pertama mematikan probe untuk sesi itu dan browser memanggil
  layanan langsung. Bila semua gagal, narasi jatuh ke Google `en-US` supaya
  tayangan tidak pernah jadi bisu.

Endpoint Google tidak resmi; bila gagal, aplikasi memberi tahu dan lanjut tanpa
suara. Dokumen HTML memuat `<meta name="referrer" content="no-referrer">`
karena endpoint menolak permintaan yang mengirim referer.

## 1d. Halaman harus selalu berada di dalam bingkai

Panel tayangan hanya menggambar di dalam `#content-frame` (1235×590,
`overflow: hidden`). Halaman di dalamnya **wajib** berhenti di `left: 0;
top: 0`; pergeseran masuk/keluar dilakukan dengan `transform`
(`translate3d`), bukan `left/top`, agar tidak memicu layout dan tetap
ter-composite.

Dua hal yang pernah membuat panel tampak gelap kosong:

1. `#current-page` masih menyimpan `left: 100%; top: 100%` dari animasi
   `left/top` lama. Setelah animasi pindah ke transform, offset itu tidak
   pernah ditimpa sehingga halaman "Now" duduk di luar bingkai.
2. Halaman alert memakai `top: 101%` sebagai posisi istirahat.

Karena itu `preparePage()` selalu memaku `left: 0px; top: 0px` sebelum
menayangkan halaman, dan `resetStage()` membersihkannya lagi. `preparePage()`
juga menggeser **semua** halaman lain keluar bingkai lebih dulu, sehingga hanya
satu halaman yang boleh berada di panggung — tanpa itu, timer yang tertunda di
tab latar bisa membuat dua halaman tampil bertumpuk. Semua halaman
**wajib** punya kelas posisi istirahat di luar bingkai (`regular-page-container`
atau `alert-page-container`); tanpa itu halaman menumpuk di layar sapaan
sebelum tayangan dimulai (`#current-page` sempat begitu). `page.css`
menjaga posisi istirahat `#current-page` di titik nol. Uji regresi
`web/tests/layout.test.mjs` menolak setiap stylesheet halaman yang memakai
`left/top: 100%`, serta memastikan `#content-container` (z 2) tetap di bawah
`#content-frame` (z 3).

## 1e. Tab disembunyikan

Browser menahan `setTimeout` di tab latar (Chrome: 1×/menit setelah beberapa
menit), sehingga rantai `await sleep(...)` pada tayangan bisa "menyusul" dan
melompati beberapa halaman sekaligus. Karena itu `visibilitychange` menangani
dua arah:

- **Tersembunyi**: `stage.pausedIndex` menyimpan halaman aktif, lalu
  `cancelRun()` menghentikan timer dan narasi.
- **Terlihat lagi**: `resumeShow()` membersihkan offset halaman, membangun ulang
  infobar/timeline/crawl, lalu melanjutkan `playSegments()` dari halaman yang
  tertunda (bukan dari awal).

## 1b. Batas radar

RainViewer (API gratis) hanya menyediakan ubin radar sampai **zoom 7**; di atas
itu servernya mengembalikan ubin placeholder "Zoom Level Not Supported". Karena
itu `RADAR_NATIVE_MAX_ZOOM = 7` dan Leaflet diatur `maxNativeZoom: 7` sehingga
zoom lebih dalam memakai ubin yang diperbesar, bukan ubin rusak.

Peta dasarnya memakai **Esri World Dark Gray Canvas** yang bebas kunci. Ubin
raster CARTO sejak 2026 mewajibkan kunci API dan menampilkan tanda air
"API KEY REQUIRED"; karena itu `basemaps.cartocdn.com` tidak dipakai lagi.

## 2. Alur data

```text
                     ┌──────────────────────────────┐
                     │        Browser (web/)        │
                     │                              │
  setup screen ─────► │ app.js                       │
  (lokasi, bahasa,    │  ├─ api.js ──► Open-Meteo    │
   satuan, flavor)    │  │            (langsung)     │
                     │  │        └─► /api/forecast  │
                     │  │            (proxy lokal)   │
                     │  │                           │
                     │  ├─ demo.js (jika dua-duanya │
                     │  │            gagal)         │
                     │  ├─ weather.js               │
                     │  │   └─ view model (id/en,   │
                     │  │      metrik/imperial)     │
                     │  ├─ flavors.js               │
                     │  │   └─ urutan segmen        │
                     │  └─ app.js                   │
                     │      ├─ render ke DOM        │
                     │      ├─ scene.js (latar)     │
                     │      ├─ radar.js (Leaflet)   │
                     │      └─ music.js (WebAudio)  │
                     └──────────────┬───────────────┘
                                    │ jika proxy dipakai
                     ┌──────────────▼───────────────┐
                     │      server.py / http.server │
                     │  intellistar/webapp.py       │
                     │    ├─ static dari web/       │
                     │    ├─ /api/health            │
                     │    ├─ /api/forecast ─────────┼──► Open-Meteo
                     │    ├─ /api/geocode  ─────────┼──► Open-Meteo Geocoding
                     │    └─ /api/alerts   ─────────┼──► api.weather.gov (AS) + GDACS (dunia)
                     │                               └──► CAP Alert Hub (negara lokasi)
                     └──────────────────────────────┘
                          intellistar/upstream.py
                          (cache TTL + validasi)
```

Catatan: browser mencoba Open-Meteo **langsung** lebih dulu karena API-nya
mendukung CORS. Proxy lokal berguna untuk deployment yang membatasi jaringan
klien, untuk caching, dan untuk menyembunyikan User-Agent NWS yang diwajibkan.

---

## 3. Modul front-end

### `js/app.js` — mesin tayangan

- Mengelola layar pengaturan, pencarian lokasi, geolokasi, unit, flavor, musik,
  dan pengaturan yang disimpan di `localStorage`.
- Mengambil data, membangun view model, merender semua halaman, lalu menjalankan
  urutan segmen.
- Mesin urutan memakai `runToken` + kumpulan timer yang bisa dibatalkan. Setiap
  `sleep()` menyimpan resolver-nya sehingga `cancelRun()` dapat menghentikan
  tayangan tanpa meninggalkan promise menggantung.
- Transisi halaman memakai CSS `left`/`top` 0,7 detik; halaman pertama masuk
  dari bawah, halaman berikutnya dari kanan.
- Timeline menggeser item dan logo sebesar 280 px / 105 px per segmen.
- Crawl menghitung kecepatan berdasarkan panjang teks agar pesan pendek tidak
  melintas terlalu cepat.

### `js/weather.js` — logika murni

Selain view model utama, ada dua produk gaya IntelliStar 1 yang murni dan diuji:

- `buildAlmanac(raw, {lang, units})` — matahari terbit/terbenam (format 24 jam
  untuk `id`, 12 jam untuk `en`), panjang siang (`formatDaylight`), tertinggi/
  terendah hari ini, dan pita UV (`uvBand`, skala WHO).
- `buildAirQuality(payload, {lang})` — AQI (skala US EPA, enam pita warna lewat
  `AQI_SCALE`/`aqiCategory`), daftar polutan, dan perkiraan polutan utama
  (konsentrasi dibanding batas atas pita "good").

- `ICONS`: 27 kode WMO → ikon siang/malam yang tersedia di aset.
- `conditionText` / `conditionShort`: teks lengkap dan versi ringkas untuk kotak
  7 hari.
- `buildViewModel(raw, { lang, units, place })`: mengubah respons Open-Meteo
  menjadi semua nilai siap tampil:
  - suhu, terasa, kelembapan, titik embun, jarak pandang, angin, hembusan,
    tekanan + tren,
  - 7 hari (maks/min, peluang hujan, UV, matahari terbit/terbenam),
  - model Hari Ini / Malam Ini / Besok / Besok Malam + narasi,
  - arah angin bahasa Indonesia (U/TL/T/TG/S/BD/B/BL),
  - format 24 jam untuk Indonesia.
- Semua input dianggap metrik; konversi dilakukan saat membentuk view model.
- `localTimeParts` memakai `utc_offset_seconds` dari lokasi, bukan zona waktu
  perangkat.

### `js/flavors.js` — port model presentasi renderE

renderE menyusun tayangan dari produk `Local_*` yang dimuat via SCMT. Di sini
produk tersebut menjadi definisi segmen:

| renderE | Segmen di sini | Durasi |
| --- | --- | --- |
| `Local_CurrentConditions` | `current` | 9 s |
| `Local_Radar` | `radar`, `zoomedRadar` | 8 s |
| `Local_Today` | `today` | 10 s |
| `Local_Tonight` | `tonight` | 10 s |
| `Local_Tomorrow` | `tomorrow`, `tomorrowNight` | 10 s |
| `Local_7Day` | `outlook` | 13 s |

| `Local_Alert` | `singleAlert`, `multipleAlerts` | 7 s |
| `Local_Regional` | `regional` | 9 s |
| `Local_Almanac` | `almanac` | 8 s |
| `Local_AirQuality` | `airQuality` | 8 s |

Flavor:

- **auto** — siang: Now, Radar, Hari Ini, Malam Ini, Besok, 7 Hari.
  Malam: Now, Radar, Malam Ini, Besok, Besok Malam, 7 Hari.
  Jika ada peringatan, halaman peringatan tampil lebih dulu dan radar
  diperbesar ikut ditayangkan.
- **full** — semua segmen, termasuk dua halaman malam.
- **compact** — Now, Hari Ini, 7 Hari (cocok untuk klip pendek).
- **storm** — peringatan (jika ada), Now, Radar, Radar detail, Hari Ini,
  7 Hari.

**Dial durasi 60/90/120 s.** `fitDuration(segments, target)` mengalikan durasi
setiap halaman dengan `target / flavorDuration(segments)`, lalu mengurung tiap
halaman di `5–18 s` (`SEGMENT_MIN_MS`/`SEGMENT_MAX_MS`). Karena ada pengurungan,
total bisa meleset sedikit (mis. 120 s → 117 s) — itu disengaja: halaman tidak
boleh menjadi sekilas atau menggantung. `auto`/`null` memakai tempo bawaan dan
flavor asli tidak pernah dimutasi.

### `js/api.js`

- `buildForecastUrl` meminta 8 hari, `timezone=auto`, satuan metrik.
- `fetchForecastRaw`: Open-Meteo → `/api/forecast` → `null` (pemanggil memakai
  demo).
- `searchPlaces`: koordinat `lat,lon`, nama wilayah (`matchRegion`), **GeoNames**
  (`name_startsWith`, `featureClass=P`, `orderby=population`), Open-Meteo
  Geocoding, Photon (kode pos dan alamat), proxy lokal, lalu daftar kota
  offline. Ketiga layanan dijalankan **paralel** (`Promise.allSettled`) dan
  digabung; satu layanan yang mati tidak menghapus hasil yang lain. Semua hasil digabung lewat `rankPlaces` (kecocokan nama persis >
  awalan > kata utuh, bobot jenis tempat `ADM1`/`PPLC`/`PPLA`, lalu populasi
  `log10`), bukan diurutkan populasinya saja.
- **Pemilih hasil pencarian**: `renderSuggestions` menambahkan baris kepala
  (`N hasil untuk “kata kunci”`), menandai tempat yang sedang dipilih, dan
  `onStart` **tidak** lagi mengambil `results[0]` bila ada lebih dari satu
  kecocokan — daftar ditampilkan dan tayangan menunggu pilihan pengguna. Enter
  pada daftar yang belum disorot hanya menyorot hasil pertama.
- `js/places.js` menyimpan tabel wilayah: 50 negara bagian AS + DC dan 34
  provinsi Indonesia beserta koordinat ibu kota wilayah. Mengetik "Arizona",
  "AZ" (huruf besar), atau "Arizona, US" langsung menghasilkan Arizona, United
  States — bukan desa bernama sama di El Salvador; "Jawa Barat"/"Jabar"
  langsung menghasilkan Indonesia. Kode dua huruf hanya berlaku bila diketik
  huruf besar agar kata biasa seperti "in" tidak dibajak.
- `reversePlace`: BigDataCloud, dengan fallback koordinat.
- `fetchNearbyCities`: Overpass API (OpenStreetMap, tanpa kunci) untuk
  `place=city|town` dalam radius 350 km, diurutkan berdasar populasi lalu
  dipotong 6. Gagal/timeout 9 s → `[]`, dan `nearbyPlaces()` dari daftar kota
  offline dipakai sebagai gantinya.
- `fetchMultiPointCurrent`: satu permintaan Open-Meteo dengan banyak koordinat
  (`latitude=` dipisah koma) untuk `temperature_2m,weather_code,is_day` semua
  kota sekaligus — bukan satu permintaan per kota.
- `fetchAirQuality`: Open-Meteo Air Quality (tanpa kunci) untuk `us_aqi`,
  PM2.5/PM10/O₃/NO₂/SO₂/CO. Gagal → `null`, dan halaman udara otomatis
  dilewati dari flavor (bukan halaman kosong).
- `fetchAlerts`: `/api/alerts` (NWS + GDACS + CAP Alert Hub; server yang menggabungkan).
- Halaman peta, peta regional, almanak, dan kualitas udara **selalu ikut tayangan**; bila datanya
  tidak tersedia, halaman menampilkan pemberitahuan sendiri (tidak lagi dibuang dari urutan).
- `alerts.js`: kode peristiwa SAME, header `ZCZC`, urutan keparahan, dan label GDACS dwibahasa.
- `/api/geocode`: proxy yang kini juga memanggil GeoNames (username dari
  `INTELLISTAR_GEONAMES_USER`, bawaan `demo`), menggabungkan hasil dengan
  Open-Meteo, membuang duplikat (nama + koordinat 2 desimal) lalu
  memperingkatnya. Galat/quota GeoNames diabaikan agar pencarian tetap hidup.
- `/api/tts` (POST, `server.py`): proxy + cache 8 jam untuk layanan EAS Tools
  TTS. Menerima JSON `{text, voice}` atau form, membatasi 1200 karakter, dan
  mengembalikan audio biner dengan `Content-Type` aslinya.
- `fetchRadarFrames`: RainViewer, di-cache 5 menit.

### Satu kanvas, banyak lapisan

`#render-frame` adalah kanvas tetap 1920×1080 yang diskalakan `resizeCanvas()` dengan satu
`transform: scale()` seragam, dan `overflow: hidden`. Artinya **semua** yang ikut mengudara —
`#content-frame`, LDL (`#crawler-container`), `#timeline-container`, `#alert-message`, badge, dan
hint — harus berada di dalam `#render-frame`. Satu `</div>` yang salah tempat pernah menutup frame
lebih awal sehingga LDL dan timeline keluar dari kanvas: keduanya tidak ikut diskalakan, tampil
melenceng dan terpotong di **semua** visual. `tests/test_markup.py` sekarang mengunci susunan itu
dengan `html.parser`.

### Panel "Now": label dan nilai dua kolom

Setiap baris kondisi memakai grid `minmax(0,1fr) auto` + `column-gap: 30px`: label menempel
kiri, nilai menempel kanan, jadi nilai selalu rata dalam satu kolom berapa pun panjang label
atau angkanya. Teks tidak boleh `wrap` — tinggi baris 80 px dengan `overflow: hidden`, dan
label yang terlipat dulu terpotong jadi "LIKE" saja.

### Narasi suara: satu katalog, tiga penyedia

`intellistar/tts.py` memegang katalog suara (`Voice`) dan urutan cadangan;
`intellistar/edgetts.py` memegang protokol Microsoft Edge (WebSocket RFC 6455
buatan sendiri di atas `socket`/`ssl`, tanpa dependensi).

```
voice id ─► provider ─► (gagal) ─► Google pada bahasa yang sama
id-ID-GadisNeural (edge)  ─► google: id
james             (eas)   ─► google: en
id                (google) ─► selesai
```

- `GET /api/tts/voices` mengirim katalog; peramban menyusun daftar pilihan
  dengan `<optgroup>` per rumpun bahasa. Host statis (GitHub Pages) menjawab
  404 dan daftar bawaan empat suara tetap dipakai.
- `POST /api/tts` menerima `{text, voice}`. Suara cloud (edge/eas) dirender
  server, di-cache di memori, lalu dikirim sebagai `audio/mpeg`.
- Token `Sec-MS-GEC` dihitung dari slot waktu 5 menit + `TrustedClientToken`,
  persis seperti Edge. Kalau Microsoft mengubah resepnya, penyedia itu gagal
  dan narasi turun ke Google — tidak pernah berhenti total.
- `tests/test_tts.py` menguji resep token, SSML, penyusunan frame biner, kodek
  WebSocket, dan **satu handshake nyata** melawan server socket lokal, supaya
  protokolnya terverifikasi tanpa jaringan luar.

### Narasi dalam bahasa suara

Teks di layar hanya ada dalam bahasa Indonesia dan Inggris, dan dulu narasi
meminjam teks itu apa pun suara yang dipilih: suara Jepang membaca kalimat
Inggris. Sekarang setiap bahasa di menu punya naskahnya sendiri.

- `web/js/narration.js` adalah satu-satunya pintu narasi. Ia menerima id
  halaman, view model, dan bahasa suara, lalu memilih sumber kalimat:
  **id/en** → naskah panjang di `i18n.js` (produk aslinya), **29 bahasa lain**
  → paket di `web/js/narration-packs-*.js`.
- Satu paket berisi 15 kalimat (sapaan, kondisi saat ini, hari ini, malam ini,
  besok, besok malam, tujuh hari, almanak, kualitas udara, radar, perbesaran
  radar, peringatan, batas waktu peringatan, pesan tidak tersedia) ditambah
  **29 nama kondisi WMO** dan **dua satuan angin yang dieja** — "kilometer per
  jam", bukan "km/h", karena suara neural membacanya huruf per huruf.
- Kalimat sengaja pendek dan kondisi berdiri sebagai kalimat sendiri
  (`{condition}. Suhu {temp} …`) supaya urutan kata bahasa apa pun tetap wajar.
- Angka, satuan suhu, dan waktu datang dari view model yang sama dengan
  halaman, jadi yang berubah hanya kata-katanya, bukan datanya.
- Bila sebuah bahasa belum punya paket, narasi kembali ke naskah Inggris —
  tidak pernah menampilkan placeholder atau kalimat kosong.

Uji `web/tests/narration.test.mjs` memeriksa ketiga puluh satu bahasa: setiap
kalimat punya placeholder yang wajib, setiap kondisi punya kata, dan hasilnya
tidak mengandung `{`, `undefined`, atau `NaN`.

### Katalog suara di sisi peramban

Daftar suara dulu hanya datang dari `GET /api/tts/voices`. Dengan `server.py` itu
cukup, tetapi situs statis (GitHub Pages) tidak punya `/api/*`, sehingga menu
narasi tinggal empat pilihan — dan keempatnya menampilkan **kunci kamus**
(`tts.enUS`, `tts.id`, …) karena entri bawaan menyimpan kunci, bukan nama.

Sekarang katalognya ikut dikirim:

- `tools/voices_js.py` menulis `web/js/voices.js` dari `intellistar/tts.py`
  (`STATIC_VOICES`). Python tetap satu-satunya sumber kebenaran;
  `tests/test_voices.py` menjalankan `--check` sehingga keduanya tidak bisa
  berbeda tanpa uji merah.
- `tts.js` memakai katalog itu sebagai isi awal `<select>`, lalu
  `loadVoices()` menimpanya dengan jawaban server (server tahu suara neural mana
  yang masih hidup hari ini).
- `voiceLabel(voice, lang)` menerjemahkan label yang berbentuk kunci (`tts.*`)
  dan membiarkan nama asli ("Gadis · Indonesia") apa adanya. Kunci yang tidak
  ada di kamus jatuh ke id suara — layar tidak pernah menampilkan `tts.sesuatu`.
- Suara neural (`edge`, `eas`) butuh proxy `/api/tts`; tanpa server, narasi turun
  ke suara Google dalam bahasa yang sama, jadi pilihan bahasa tetap dihormati.

Default instalasi baru adalah suara neural (`id-ID-GadisNeural`), bukan suara
Google yang robotik. Id lama `en-US` (dulu [VT] James) dimigrasikan ke `james`
di versi setelan 4, sehingga pengguna lama tidak kehilangan suaranya.

### Rekam tayangan

Tayangan ini DOM + CSS, jadi tidak ada `<canvas>` yang bisa dibaca piksel per piksel tanpa
pustaka render. Yang dipakai: `getDisplayMedia` (tab yang dipilih, beserta audionya bila
"Bagikan audio tab" dicentang) lalu `MediaRecorder`.

Masalahnya, stream itu mencakup **seluruh tab** (padding jendela, tombol aplikasi). Karena itu
gambarnya dikomposisi ulang: potongan 1920×1080 milik `#render-frame` dihitung lewat `cropBox()`
(rect CSS × skala `videoWidth / innerWidth`, supaya benar di layar 2× dan halaman yang di-zoom),
digambar ke kanvas tersembunyi berukuran sesuai preset, dan kanvas itulah yang direkam —
`captureStream(fps)` plus track audio tab. Hasilnya persis kanvas siaran, tanpa HUD.

Kontrol rekam sengaja diletakkan **di luar** `#render-frame`, jadi tidak pernah ikut terpotret dan
tetap terbaca pada skala kanvas berapa pun.

Pilihan yang tersedia: kualitas 1080p/720p/480p, 24/30/60 fps, video + suara atau suara saja,
format otomatis/WebM/MP4 (yang tidak didukung peramban dinonaktifkan lewat
`MediaRecorder.isTypeSupported`), dan batas waktu (tanpa batas, 1/3/5/10 menit). Nama berkas
mengikuti kota dan waktu: `IntelliStar-Palembang-20261211-134507.webm`.

Kalau peramban tidak punya `MediaRecorder` atau `getDisplayMedia`, tombol rekam disembunyikan
ali-alih menampilkan kontrol yang mati.

### Cache aset

`index.html` menambahkan `?v=<versi>` pada setiap CSS/JS lokal, dan server mengirim
`Cache-Control: no-store` untuk `.html/.css/.js/.json`. Tanpa itu, CSS lama yang tersimpan di
browser bisa bercampur dengan markup baru dan membuat perbaikan tata letak terlihat tidak
jalan.

### Langit yang mengikuti kondisi (Visual Hitam & Putih)

Dulu latar tayangan adalah **satu** foto (`landscape.jpg`) untuk semua keadaan,
jadi halaman badai muncul di atas lembah yang cerah dan halaman "Malam Ini"
tampil di bawah langit tengah hari. Sekarang langitnya foto yang mengikuti
kondisi halaman yang sedang tampil (`web/js/scene.js`):

| kondisi | siang | malam |
| --- | --- | --- |
| cerah | `clear-day` | `clear-night` |
| berawan sebagian (kode 1–2) | `partly-day` | `overcast-night` |
| mendung (kode 3) | `overcast-day` | `overcast-night` |
| hujan / hujan es | `rain-day` | `overcast-night` + garis hujan |
| badai | `storm-day` | `overcast-night` + garis hujan |
| salju | `snow-day` | `snow-day` (digelapkan) |
| kabut | `fog-day` | `overcast-night` |

![Sembilan foto langit](../docs/scene-photos.jpg)


- `sceneSubjectFor(vm, segmentId)` memilih kondisi tiap halaman: produk siang
  (`today`, `tomorrow`, `outlook`) tetap siang walau tayangan malam, sedangkan
  `tonight`/`tomorrowNight` memakai frame malam — persis rundown aslinya.
  `playSegments()` memanggil `applyScene()` sebelum halaman tampil.
- Dua lapisan `.scene-photo` bergantian dengan transisi opasitas 900 ms; satu
  lapisan saja akan berkedip karena `background-image` tidak bisa dianimasikan.
  Gambar di-`decode()` dulu supaya frame setengah jadi tidak sempat terlihat.
- Foto siang yang dipakai malam diberi `data-tone="dusk"` (brightness 0.5),
  jadi tidak ada lagi "tengah hari" di belakang halaman malam.
- Di atas foto ada **scrim** (`.scene-sky`) dan vignette: putihnya teks tetap
  terbaca tanpa mengubur fotonya. Panel Visual Hitam dinaikkan ke 0.7 karena
  foto cerah membuat panel 0.62 terasa pudar.
- Lapisan matahari dan awan buatan CSS dibuang — fotonya sudah punya keduanya;
  garis hujan tetap ada karena hanya itu yang memberi gerak.
- Mode ringan mematikan transisi (potong langsung) tapi mempertahankan filter
  nada, kalau tidak halaman malam akan berlatar foto siang.
- Generasi 1 tidak tersentuh: `body.visual-gen1 .scene-photo { display: none }`
  karena langitnya memang digambar sendiri (langit datar, bukan foto).

### Tiga visual (Hitam, Putih, Generasi 1)

Ketiga visual memakai DOM, animasi, dan data yang sama; yang berbeda hanya lapisan CSS. Tiap skin
dimuat terakhir dan **setiap** aturannya diawali kelas `<body>`-nya sendiri, jadi memilih satu tidak
mengubah yang lain:

- **Hitam** (`classic`, tanpa kelas tambahan): `#content-container` gelap transparan di atas foto,
  teks putih.
- **Putih** (`body.visual-xd`, gaya mengudara 2019 / IntelliStar 2 XD): panel frosted terang dengan
  tulang amber di tepi kiri, judul navy, kartu 7 hari putih, LDL biru tua solid, infobar plat navy.
- **Generasi 1** (`body.visual-gen1`, paket `intellistar-32` / IntelliStar 1): urutannya mengikuti
  frame siaran aslinya — langit terang (`assets/backgrounds/gen1-sky.jpg`), judul produk putih di
  atas foto dengan garis putih di bawahnya, **strip nama kota** (`#city-strip`, kaca biru muda
  bertulisan gelap), lalu panel produk dari gambar asli repo rujukan (kotak per produk: `current_box`,
  `text_forecast_box`, `daypart_box`, `7_day_box`, `alm_climo_box`, `aq_1_box`,
  `nws_headlines_box`), dengan band bawaan gambar digeser keluar
  (`background-position: 0 -60px`) karena nama kota sudah punya strip sendiri; peta radar/regional
  dibuat mengisi seluruh badan produk (`top: 0; height: 100%`). Teks isi `#171717` dengan Helvetica bold.
  Baris bawah: LDL biru (`blueldl.png`) berisi tab **NOW**, nama kota, bacaan sebaris
  (`DEWPOINT 38°`), plat jam dan suhu, `weather.com`, plus strip crawl (`scrolltextbox.png`);
  logo TWC turun ke sudut kanan bawah (`#gen1-logo`) dan infobar atas disembunyikan. Peringatan
  memakai kotak bulletin gelap sehingga teksnya terang. Gambar dari repo rujukan itu **GPL-3.0**
  (latar langit buatan sendiri, tetap MIT); kodenya tetap MIT. Warna dan geometri diambil dari `webroot/css/intellistar-32-2009.css` dan
  `webroot/images/boxes/*.png` milik [MistWeatherMedia/intellistar-1](https://github.com/MistWeatherMedia/intellistar-1).

  **Panel mengisi layar.** Kotak produk 1235×590 dulu diletakkan di `left: 150px` pada panggung
  1920 — sisa 535 px langit kosong di kanan, dan isinya terlihat berat ke kiri. Sekarang
  `#content-frame` diskalakan `1.5` (`--gen1-panel-scale`) dan dipusatkan (`left: 50%` +
  `translateX(-50%)`, origin `50% 0`): 1852 px lebar (96%), 885 px tinggi, mulai 30 px dari atas.
  Yang berubah hanya faktor skala; setiap offset di dalam produk — lingkaran kondisi, kartu tujuh
  hari, peta — tetap di tempat yang dirancang, hanya ikut membesar. Baris crawl memakai skala yang
  sama lalu diletakkan tepat di bawah panel (`top: 884px`), jadi lebarnya selalu sama dengan panel
  dan logo TWC duduk di sudut kanan bawahnya. Strip segmen (`#timeline-container`, tab
  *Radar / Regional / Tonight* berikut progress bar) **disembunyikan** di skin ini: frame rujukan
  hanya punya judul, strip kota, panel, dan LDL — dan strip itu dulu menutupi slogan penutup.
LDL dipakai bersama ketiga visual: `renderLdl()` menulis tiap bacaan sebagai
`.ldl-label` + `.ldl-value`, jadi skin bisa menumpuk label kecil di atas angka besar (Generasi 1)
atau menaruhnya sebaris (Hitam/Putih). Blok bacaan tidak boleh menyusut — dulu `max-width: 62%`
membuat "Pressure 1010 mb" terpotong; sekarang `#ldl-container` memakai `flex: 0 0 auto` dan
giliran `#crawl-viewport` yang menyerahkan ruang, ditambah cadangan `.ldl-compact` yang mengecilkan
huruf bila terjemahan terlalu panjang.

`state.visual` (`'classic'` | `'xd'` | `'gen1'`) disimpan di `localStorage` bersama setelan lain dan
diterapkan oleh `applyVisual()` yang hanya membalik kelas di `<body>`; karena itu pilihan bisa
diganti tanpa memuat ulang, bahkan saat siaran berjalan. Styling kartu pemilih tinggal di
`setup.css`, sedangkan tiap skin hanya berisi aturan tayangan yang di-scope ke kelasnya.

### Halaman 7 Hari

- Satu baris **flex** berisi tujuh kolom sama lebar (`.outlook-strip` →
  `.outlook-day { flex: 1 1 0 }`). Sebelumnya dua kontainer mengambang dengan
  lebar tetap (350 px + 880 px); bila kerangka menyempit, dua hari terakhir
  terdorong keluar bingkai sehingga halaman tampak hanya berisi lima hari.
- `.day-icon` memakai flex agar ikon tidak pernah melampaui kolom, dan media
  query menyusutkan angka pada layar sempit.
- Saat ending, halaman keluar lebih dulu (`hidePage`) sebelum slogan
  `#ItsAmazingOutThere` muncul, jadi tulisan besar itu tidak lagi menumpuk di
  atas angka prakiraan.

### `js/regional.js` — peta regional

- Satu peta Leaflet (ubin Esri Dark Gray, sama seperti radar) di halaman
  `regional-page`; Leaflet dimuat lewat `ensureLeaflet()` milik `radar.js`.
- Tiap kota tetangga menjadi marker DOM (`divIcon`): suhu, ikon kondisi, dan
  nama kota. Kota terpilih ditandai `is-center` dengan cincin biru.
- `fitBounds` ke semua titik supaya seluruh wilayah masuk layar; peta tidak
  bisa digeser/zoom (tayangan pasif, hemat GPU).
- Leaflet gagal dimuat → `#regional-fallback` tampil, tayangan lanjut. Bila
  tidak ada satu pun titik bersuhu, segmen `regional` dilewati dari flavor.
- `buildRegionalModel()` (di `weather.js`) yang memadukan kota + ramalan
  menjadi `{points[]}` — bebas DOM sehingga bisa diuji unit.

### `js/radar.js`

- Dua peta Leaflet: radar utama dan radar diperbesar.
- Basemap CARTO gelap, marker berdenyut, cincin radius 60 km.
- Bingkai radar RainViewer terakhir dianimasikan tiap 700 ms.
- `tileerror` berulang atau API radar gagal → panel fallback; halaman prakiraan
  tetap berjalan.

### `js/music.js`

- Progresi ii–V–I empat birama, pad, bass, hi-hat, melodi listrik-piano acak.
- Semua suara dibuat dengan osilator/noise buffer; tidak ada aset audio.
- `arm()` membuat AudioContext di dalam gesture pengguna dan tidak pernah
  menggantung (resume dibatasi 700 ms).

### LDL — garis data bawah

- `#crawler-container` kini dua bagian: `#crawl-viewport` (marquee) dan
  `#ldl-container` (blok data observasi), seperti LDL IntelliStar 1.
- Empat tipe (`setup.ldl`): `both` (crawl + observasi), `obs` (observasi saja),
  `crawl` (marquee saja), `off`. Kelas `ldl-*` pada kontainer yang mengatur
  tampilan, jadi tidak ada layout yang dihitung ulang saat berganti.
- Blok observasi berganti tiap 4,2 s: suhu/terasa → lembap/titik embun →
  angin/hembusan → tekanan/jarak pandang. Timer dimatikan di `hideCrawl()` dan
  `resetStage()`.

### Memilih lokasi: pencarian, geolokasi, peta

Tiga jalan menuju tempat yang sama, karena masing-masing gagal di situasi yang
berbeda:

- **Pencarian** (`setup.locationPlaceholder`) — GeoNames/Open-Meteo/Photon, plus
  daftar hasil kalau namanya ambigu. Butuh ejaan yang benar dan koneksi.
- **Lokasi saya** (`#geo-btn`) — geolokasi peramban + reverse geocoding. Bisa
  gagal karena izin, iframe, atau perangkat yang tidak punya posisi sama sekali
  (layanan lokasi sistem mati: Chrome melaporkan *denied* walau situs sudah
  diizinkan). Karena itu pesan `setup.geoBlocked` tidak lagi menyalahkan izin
  situs, dan tombol peta diberi sorotan.
- **Peta** (`#map-btn` → `js/mappicker.js`) — tidak butuh izin, tidak butuh
  papan tombol. Klik peta atau geser pin; `describePoint()` mengubah titik itu
  jadi nama: reverse geocoder dulu, lalu kota terdekat dari daftar bawaan
  `places.js` bila jaraknya ≤ 45 km, dan kalau tidak ada, koordinatnya sendiri
  (`2.991°S 104.757°E`) — prakiraan cuaca hanya perlu lat/lon, jadi pemilihan
  tidak boleh gagal hanya karena geocoder mati.

Leaflet dipakai bersama halaman radar (`ensureLeaflet()`) dan basemap-nya sama
(Esri dark canvas tanpa kunci), jadi tidak ada muatan baru di layar awal:
`vendor/leaflet` baru diunduh saat peta atau radar pertama kali diminta.
Dialog hidup di dalam `#setup` supaya mewarisi palet konsol (variabel
`--panel`, `--ink`, …) tanpa mendefinisikan ulang tema.

### Tab "SEKARANG" di LDL Generasi 1

Tab kiri LDL adalah kotak 76 px di frame rujukan — pas untuk "NOW", tidak untuk
"Sekarang", apalagi "Maintenant". Dulu label diterjemahkan lalu melimpah keluar
plat, dan karena warnanya `#00133a` di atas bar biru tua, yang terlihat hanya
potongan kata: **"SEKAR"**. Sekarang plat memakai `width: auto` +
`min-width: 76px` (padding 12 px, `overflow: hidden`), dan
`syncLdlNowTab()` di `app.js` mengecilkan huruf bila label lebih lebar dari
108 px lalu menggeser `#ldl-city` sejauh lebar plat + 14 px. Fungsi itu
dipanggil dari `refreshI18n()` (ganti bahasa) dan `applyVisual()` (ganti skin),
jadi tab selalu pas di bahasa mana pun.

### `js/tts.js`

- `chunkText`, `narrationFor`, `estimateSpeechMs` murni dan diuji unit.
- `Speech` memutar potongan berurutan; `en-US` lewat EAS Tools `[VT] James`
  (`easAudioUrl`, `easText`, `easFormBody`, `extractEasDownloadLink`), bahasa
  lain tetap Google Translate.
- `resetEasProxyProbe()` mengulang deteksi proxy setelah jaringan pulih.

### `js/i18n.js`

- Kamus datar `id` dan `en`, interpolasi `{nama}`.
- `applyTranslations` memproses `data-i18n` dan `data-i18n-attr`.
- Teks dinamis (narasi, kondisi, crawl, pesan status) selalu lewat `t()`.

### `js/demo.js`

- PRNG `mulberry32` dengan seed dari nama lokasi, koordinat, dan tanggal.
- Model iklim sederhana: lintang, musim, amplitudo harian, kelembapan, rezim
  cerah/hujan/badai.
- Menghasilkan 192 jam + 8 hari data dengan bentuk yang sama seperti Open-Meteo.

---

## 4. Server

### Endpoint

| Endpoint | Parameter | Respons |
| --- | --- | --- |
| `GET /api/health` | — | `{status, app, version, weather, demo_fallback, time}` |
| `GET /api/forecast` | `lat`, `lon` | JSON Open-Meteo, cache 5 menit |
| `GET /api/geocode` | `q`, `lang` | `{results: [...]}`, cache 24 jam |
| `GET /api/alerts` | `lat`, `lon`, `cc` | `{alerts: [...]}` — NWS (AS) + GDACS (radius 750 km) + CAP Filtered Alert Hub (negara `cc`), feed di-cache 5 menit, dokumen CAP 30 menit |

Kesalahan:

- `400` — parameter tidak valid.
- `502` — upstream tidak terjangkau; body berisi `{"error": "...", "demo": true}`
  agar klien tahu harus memakai data contoh.
- `404` — endpoint/berkas tidak ada.

### Static

- Hanya melayani berkas di bawah `web/`.
- Path dinormalisasi, `..` dan komponen berawalan titik ditolak.
- MIME lengkap untuk HTML/CSS/JS/SVG/font/JSON.
- ETag + `If-None-Match`, cache 1 jam untuk aset, `no-cache` untuk HTML/JSON.
- `HEAD` didukung.

### Keamanan & ketahanan

- Tidak ada eksekusi kode dari input pengguna.
- Validasi koordinat dan panjang query.
- Cache thread-safe.
- Upstream error tidak pernah membuat server berhenti.
- `ThreadingHTTPServer` dengan thread daemon.

---

## 4a. Siaran langsung (HLS)

Rekam (bagian *Rekam tayangan*) menghasilkan berkas di peramban. Siaran langsung
memakai jalur yang berbeda: halaman dijalankan di Chromium tanpa jendela, frame-nya
diambil lewat protokol DevTools, lalu ffmpeg mengubahnya menjadi playlist HLS yang bisa
dibuka pemutar mana pun.

```text
python3 stream.py
   │
   ├─ server.py (webapp)  :8000   halaman ?lat&lon&name&autostart=1[&visual]
   ├─ chromium --headless=new --remote-debugging-port=N
   │        └─ CDP: Page.startScreencast (jpeg, quality 80)
   │              frame base64 → Page.screencastFrameAck
   ├─ pipe:0 → ffmpeg (image2pipe) → .live/live.m3u8 + .live/seg_00000.ts …
   └─ server HLS :8090 → / (pemutar), /live.m3u8, /seg_*.ts, /healthz
```

**Frame, bukan layar.** `Page.startScreencast` mengirim gambar JPEG setiap kali
halaman selesai melukis, dan setiap frame **wajib** dijawab `Page.screencastFrameAck`
— tanpa ack Chrome berhenti mengirim. Karena kedatangan frame tidak rata (halaman
statis bisa diam beberapa detik), `Screencast.pump()` menyimpan frame terakhir dan
menuliskannya ulang pada clock tetap (`fps`) supaya input ffmpeg tetap CFR; kalau
tidak, segmen HLS akan bolong dan pemutar tersendat.

**Perintah encoder** (`intellistar/hls.py` → `ffmpeg_command`):

```text
ffmpeg -hide_banner -loglevel warning -nostdin
       -f image2pipe -framerate <fps> -i pipe:0
       -an -c:v libx264 -preset veryfast -tune zerolatency -profile:v main
       -pix_fmt yuv420p -b:v 4000k -maxrate … -bufsize …
       -g <fps*2> -keyint_min <fps*2> -sc_threshold 0
       -f hls -hls_time 4 -hls_list_size 6
       -hls_flags delete_segments+omit_endlist+independent_segments
       -hls_segment_filename seg_%05d.ts live.m3u8
```

`-an` karena audio narasi diputar di peramban, bukan di encoder. GOP dikunci ke dua
detik (`-sc_threshold 0` mematikan keyframe adaptif) agar setiap segmen mulai dari
keyframe dan pemutar bisa melompat ke segmen terbaru tanpa menunggu.

**Playlist hidup.** `omit_endlist` membuat playlist tidak pernah ditutup selama siaran,
sehingga pemutar tahu ini stream hidup, bukan VOD. Saat Ctrl+C (atau `--duration`
habis), `finish_playlist()` menambahkan `#EXT-X-ENDLIST` supaya potongan terakhir tetap
bisa diputar ulang. `delete_segments` membuang segmen di luar daftar, jadi folder
`.live/` tidak tumbuh tanpa batas.

**Server pemutar** (`build_live_server`): `ThreadingHTTPServer` kecil yang melayani
`web/live.html`, playlist (MIME `application/vnd.apple.mpegurl`, `no-store` — playlist
berubah tiap segmen), segmen `.ts` (`video/mp2t`, cache panjang), `hls.js` dari
`web/vendor/`, dan `/healthz`:

```json
{"live": true, "segments": 6, "sequence": 42, "target_duration": 4,
 "duration": 24.0, "ended": false, "age": 1.2, "segments_on_disk": 6}
```

`live` bernilai benar bila ada **≥ 2 segmen** dan playlist belum `ENDLIST` — satu segmen
belum cukup untuk pemutar memulai. Halaman pemutar memakai JSON ini untuk menampilkan
lencana **LIVE**; kalau peramban tidak punya HLS bawaan (Chrome, Firefox), `hls.js`
dimuat dari repo, bukan CDN.

**Kenapa dua server?** Server aplikasi (`:8000`) melayani halaman dan `/api/*`; server
HLS (`:8090`) melayani video dan bisa dibuka perangkat lain di jaringan tanpa ikut
mengekspos API. Keduanya `ThreadingHTTPServer` dengan thread daemon, jadi satu proses
Python cukup.

**Batas.** Tanpa ffmpeg/Chromium `stream.py` berhenti dengan kode 2 dan menyarankan
`--check`. Stream hanya video. Chromium dijalankan sebagai root di dalam container
menambahkan `--no-sandbox` otomatis (kalau tidak, Chromium menolak start).

---

## 5. Lokalisasi Indonesia

| Area | Contoh |
| --- | --- |
| Label halaman | `Sekarang`, `Prakiraan`, `Prakiraan 7 Hari` |
| Kondisi | `Berawan Sebagian`, `Hujan Petir dan Es` |
| Narasi | “Hari ini di Palembang, cuaca diperkirakan hujan lokal ringan. Suhu tertinggi sekitar 33° dengan peluang hujan 70 persen.” |
| Arah angin | `U`, `TL`, `T`, `TG`, `S`, `BD`, `B`, `BL` |
| Hari | `MIN SEN SEL RAB KAM JUM SAB` |
| Satuan | `km/jam`, `km`, `hPa`, `°C` |
| Jam | 24 jam mengikuti zona waktu lokasi |
| Pesan | pencarian, geolokasi, radar, mode demo, pengulangan |

Menambah bahasa:

1. Tambahkan objek bahasa baru di `web/js/i18n.js` (semua kunci).
2. Tambahkan `LANGS` dan dukungan di `normalizeLang`.
3. Tambahkan tombol di `#lang-control`.
4. Tambahkan kondisi `wxs.*` bila perlu.
5. Tambahkan uji terjemahan.

---

## 6. Uji

- **Node** (`web/tests/weather.test.mjs`): logika murni, view model, demo,
  flavor, URL, offline search, scene, i18n.
- **Python** (`tests/`): cache & validasi upstream, normalisasi geocoding,
  alert, static server, traversal, endpoint, fallback 502.
- Fixture `web/tests/fixtures/palembang-openmeteo.json` adalah respons
  Open-Meteo sintetis 8 hari untuk Palembang, sehingga uji tidak membutuhkan
  jaringan.

---

## 7. Batasan teknis

- Tidak ada build step, jadi modul harus disajikan lewat HTTP (bukan `file://`).
- Halaman radar membutuhkan Leaflet + tile jaringan; tanpa itu, panel fallback
  muncul.
- NWS hanya mencakup AS; negara lain tidak punya sumber peringatan seragam.
- Musik generatif tidak dapat direkam langsung tanpa MediaRecorder tambahan.
- Data prakiraan mengikuti resolusi model Open-Meteo, bukan sensor lokal.
