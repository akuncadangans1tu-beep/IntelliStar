# IntelliStar

[![Deploy GitHub Pages](https://github.com/akuncadangans1tu-beep/IntelliStar/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/akuncadangans1tu-beep/IntelliStar/actions/workflows/pages.yml)
**▶ [Buka tayangan langsung](https://akuncadangans1tu-beep.github.io/IntelliStar/)** · tanpa instalasi, cukup buka di browser.

**Bahasa Indonesia** (berkas ini) · **English:** [README.en.md](README.en.md)

Emulator **Local on the 8s** ala The Weather Channel, dibangun ulang sebagai aplikasi web. Mendukung **Bahasa Indonesia** secara penuh dan mengambil **cuaca terkini untuk lokasi mana pun di dunia** — bukan cuma kode pos Amerika Serikat.

Proyek ini menggabungkan dua sumber inspirasi:

- **[qconrad/intellistar-emulator](https://github.com/qconrad/intellistar-emulator)** — rekreasi visual IntelliStar (gaya 2013): tata letak, CSS, ikon kondisi, logo, dan grafis timeline.
- **[LeWolfYT/renderE](https://github.com/LeWolfYT/renderE)** — renderer IntelliStar 1 berbasis Python/raylib. Model presentasinya (produk `Local_*`, flavor/segmen, alert lebih dulu, crawl LDL) diporting ke mesin tayangan web di sini.

> Proyek penggemar untuk tujuan edukasi. Tidak berafiliasi dengan The Weather Channel. Lihat [NOTICE.md](NOTICE.md).

---

## Fitur

| Fitur | Keterangan |
| --- | --- |
| Bahasa Indonesia | Seluruh teks tayangan, nama kondisi WMO, narasi prakiraan, arah angin, nama hari, jam 24 jam, dan pesan kesalahan. Tersedia juga English. |
| Bahasa tayangan | Lima bahasa: **Indonesia, English, Español, Português, 日本語**. Seluruh teks yang tampil di tayangan — judul halaman, timeline, nama kondisi, garis data bawah, narasi — diterjemahkan. Setelan sendiri lengkap dalam Indonesia dan English; untuk tiga bahasa baru, bagian setelan yang belum diterjemahkan memakai English (bukan Indonesia). |
| Rotasi lokasi | Hingga **tiga kota bergantian**: satu putaran penuh per kota, lalu pindah ke kota berikutnya. Daftar kota disimpan, kota ganda ditolak, dan kota yang sedang tayang ditandai. |
| Setahun yang lalu | Halaman **Setahun yang Lalu**: tanggal yang sama tahun lalu, tinggi/rendah, curah hujan, dan kondisinya, dari arsip Open-Meteo. Bila arsip tak terjangkau, halaman mengatakannya — bukan menampilkan nol. |
| Pasang & offline | Ada **manifest**, ikon, dan **service worker**: aplikasi bisa dipasang ke layar utama dan tayangan tetap terbuka tanpa jaringan (data jatuh ke mode demo). Cache dinamai menurut versi build, jadi versi baru langsung menggantikan yang lama tanpa "hapus cache". |
| Screenshot & tautan | Tombol **Screenshot** menyimpan bingkai tayangan sebagai PNG 1920×1080; tombol **Bagikan** menyalin tautan yang memuat seluruh setelan (lokasi, bahasa, satuan, visual, flavor, panjang tayangan, suara, switch) dan membukanya kembali apa adanya. |
| Peta regional | Halaman **Regional** menampilkan peta wilayah sekitar kota terpilih (ubin Esri, tanpa kunci API) dengan suhu, ikon kondisi, dan nama kota tetangga. Daftar kota dari OpenStreetMap/Overpass, kondisi semuanya diambil lewat satu permintaan Open-Meteo. Bila layanan peta tidak terjangkau, halaman menampilkan catatan rapi — bukan peta kosong. |
| Durasi tayangan | Pilihan panjang tayangan **60 / 90 / 120 detik** (atau bawaan). Seluruh halaman diskalakan proporsional, tiap halaman dikurung 5–18 detik agar tidak ada yang sekilas atau menggantung. |
| Garis data bawah (LDL) | Strip bawah ala IntelliStar 1: teks berjalan plus blok observasi bergilir (suhu/terasa, lembap/titik embun, angin/hembusan, tekanan/jarak pandang). Mode **crawl + observasi**, **observasi saja**, **crawl saja**, atau **mati**. |
| Almanak & kualitas udara | Halaman **Almanak** (matahari terbit/terbenam, panjang siang, indeks UV) dan **Kualitas Udara** (AQI skala US EPA dengan warna per pita) — dua produk khas IntelliStar 1. Data AQI dari Open-Meteo Air Quality, tanpa kunci API. |
| Pencarian tempat | **GeoNames** (tanpa API key, cukup username), digabung dengan Open-Meteo Geocoding + Photon (kode pos/alamat) lalu diperingkat. Daftar hasil bisa dipilih sendiri; nama besar tetap didahulukan. |
| Cuaca global | Open-Meteo (tanpa API key) untuk kota, kecamatan, atau koordinat `lat,lon`. Kode pos/alamat dicari lewat Photon bila tersedia di OpenStreetMap. Nama wilayah juga dikenali: 50 negara bagian AS + DC dan 34 provinsi Indonesia (mis. "Arizona" → Arizona, United States; "Jawa Barat" → Indonesia) memakai koordinat ibu kota wilayah. Ada pencarian offline bawaan. |
| Lokasi | Tiga cara memilih tempat: **pencarian** nama/kode pos/koordinat, **Lokasi saya** (geolokasi browser + reverse geocoding), dan **Peta** — klik atau geser pin di peta, tanpa izin lokasi dan tanpa mengetik. Bila reverse geocoding tidak tersedia, nama diambil dari kota terdekat di daftar bawaan, atau koordinatnya sendiri. |
| Radar global | Ubin radar RainViewer di atas peta **Esri** (tanpa kunci API — CARTO kini mewajibkan kunci), animasi 2 jam, marker lokasi. Ubin asli dibatasi zoom 7 (batas gratis RainViewer) lalu diperbesar Leaflet, jadi tidak muncul kotak "Zoom Level Not Supported". Fallback rapi bila offline. |
| Narasi suara (TTS) | Suara neural **Microsoft Edge** yang dirender server — gratis, tanpa kunci API, **60+ suara dalam 27 bahasa**. Seluruh katalog ikut dikirim bersama halaman (`web/js/voices.js`), jadi GitHub Pages pun menampilkan semua suara, bukan cuma empat: Indonesia (Gadis, Ardi), Jawa (Siti, Dimas), Sunda (Tuti, Jajang), English US/UK/AU/IN, Melayu, Filipino, Thai, Vietnam, Hindi, Tamil, Jepang, Korea, Mandarin, Spanyol, Prancis, Jerman, Italia, Portugis, Belanda, Swedia, Denmark, Norwegia, Finlandia, Polandia, Ceko, Turki, Rusia, Ukraina, Arab, Ibrani, Yunani, Rumania, Hungaria. Narasi **selalu dalam bahasa suara yang dipilih** — 29 bahasa punya naskahnya sendiri, jadi suara Jepang membaca bahasa Jepang, bukan bahasa Inggris. Pilihan **[VT] James dari EAS Tools** (50 permintaan/hari) tetap ada. Bila penyedia tidak terjangkau, narasi otomatis turun ke suara cadangan dalam bahasa yang sama. Narasi mengikuti halaman (Now, Hari Ini, Malam Ini, Besok, 7 Hari, Radar, alert), musik dikecilkan otomatis saat narator bicara. |
| Mode ringan | Otomatis aktif di perangkat lama (≤ 4 core, RAM kecil, `prefers-reduced-motion`, atau Data Saver) dan bisa dinyalakan manual. Mematikan animasi latar, blur, bayangan besar, angka yang menghitung naik, serta memangkas frame radar. |
| Langit mengikuti cuaca | Visual Hitam dan Putih memakai **foto langit** yang berganti sesuai kondisi halaman yang sedang tayang: cerah, berawan sebagian, mendung, hujan, badai, salju, atau kabut — masing-masing punya versi siang dan malam. Ganti halaman berarti ganti langit, dengan transisi lembut 0,9 detik, dan foto siang yang dipakai malam otomatis digelapkan. Visual Generasi 1 tetap memakai langit datarnya sendiri. |
| Ringan saat memuat | Leaflet (140 KB) baru diunduh ketika halaman radar pertama muncul, font siaran memakai `font-display: swap`, dan latar 1080p tidak dirender selama layar setup terbuka. |
| Mode demo | Bila layanan cuaca tidak terjangkau, data contoh yang realistis dihasilkan secara deterministik agar semua halaman tetap bisa diputar. |
| Tayangan lengkap | Sapaan, Now, Radar, Hari Ini, Malam Ini, Besok, Besok Malam, Prakiraan 7 Hari, crawl berjalan, timeline, dan ending. |
| Visual | Tiga pilihan di halaman awal: **Visual Hitam** (panel gelap transparan di atas foto), **Visual Putih** (panel frosted terang, teks navy, aksen amber — IntelliStar 2 XD), dan **Visual Generasi 1** (IntelliStar 1: langit terang, judul putih di atas foto dengan garis putih, strip nama kota, lalu panel produk terang **seukuran panel Visual Putih** (1235×590) yang dipusatkan, dengan jarak 14 px ke LDL, LDL biru dengan tab NOW, nama kota, bacaan, plat jam/suhu, dan blok weather.com + logo TWC di dalam ujung kanan LDL; tanpa strip tab segmen). Pilihan disimpan dan bisa diganti kapan saja. |
| LDL | Baris bacaan di bawah layar: label kecil di atas angka besar. Lebarnya tidak pernah dipotong — bila teks terlalu panjang, hurufnya yang mengecil. |
| Flavor tayangan | Otomatis (siang/malam), Lengkap, Ringkas, dan Fokus Badai — port konsep flavor renderE. |
| Peringatan | Tiga sumber: NWS (AS), GDACS (bahaya sedunia dalam radius 750 km), dan **CAP international dari [Filtered Alert Hub](https://www.alert-hub.org/fah)** untuk negara lain. Diurutkan dari yang paling berat, lengkap dengan kode peristiwa SAME dan header `ZCZC`. |
| Rekam tayangan | Tombol **Rekam** (atau tombol `R`) menyimpan tayangan ke berkas: pilih **kualitas** (1080p/720p/480p), **fps** (24/30/60), **video + suara** atau **suara saja**, **format** (otomatis/WebM/MP4 — yang tidak didukung peramban dinonaktifkan), dan **batas waktu** (tanpa batas, 1–10 menit). Perekaman memakai screen capture tab, lalu dipotong persis ke kanvas 16:9 — tanpa tombol aplikasi dan tanpa bingkai jendela. Nama berkas mengikuti kota + waktu, mis. `IntelliStar-Palembang-20261211-134507.webm`. |
| Siaran langsung | `python3 stream.py` menyiarkan tayangan sebagai **HLS** sungguhan: playlist `live.m3u8` + segmen `.ts` yang bisa dibuka di VLC, ffplay, Safari, atau halaman pemutar bawaan `http://localhost:8090/`. Yang direkam adalah render kanvas, bukan layar — lihat [Siaran langsung](#siaran-langsung-m3u8). |
| Musik | Musik latar jazz dan jingle disintesis dengan Web Audio API — tanpa file audio besar. Ingin lagu sendiri? Tarik berkas audio ke halaman awal (atau klik kotak **Musik sendiri**): berkas itu diputar berulang selama tayangan, menggantikan musik bawaan, dan disimpan di perangkat (IndexedDB) supaya tetap ada pada tayangan berikutnya — tidak pernah diunggah ke mana pun. |
| Satuan | Metrik (default) atau imperial. |
| Tanpa dependensi | Server hanya memakai pustaka standar Python 3. |

---

## Menjalankan

Butuh **Python 3.10+** (tanpa `pip install` apa pun).

```bash
git clone https://github.com/akuncadangans1tu-beep/IntelliStar.git
cd IntelliStar
python3 server.py
```

Buka <http://localhost:8000>.

Opsi lain:

```bash
python3 server.py --port 8080        # ganti port
PORT=3000 python3 server.py          # lewat environment variable
python3 server.py --host 127.0.0.1   # hanya lokal
INTELLISTAR_GEONAMES_USER=akun_saya python3 server.py   # username GeoNames sendiri
```

Pencarian memakai GeoNames. Tanpa konfigurasi, proxy server memakai akun `demo`
bawaan GeoNames yang kuotanya kecil; untuk pemakaian rutin, buat akun gratis di
<https://www.geonames.org/login> lalu isi `INTELLISTAR_GEONAMES_USER`.

### Docker

```bash
docker build -t intellistar .
docker run --rm -p 8080:8000 intellistar
# buka http://localhost:8080
```

### GitHub Pages (tanpa server sama sekali)

Repo ini juga bisa dijalankan sebagai situs statis murni di GitHub Pages:

**<https://akuncadangans1tu-beep.github.io/IntelliStar/>**

Deploy otomatis lewat workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) setiap kali `main` berubah (atau manual dari tab **Actions → Deploy GitHub Pages → Run workflow**). Pull request hanya menjalankan tahap *build*; deploy hanya dari `main`.

Situs untuk repo ini sudah aktif. Untuk fork baru ada **satu kali setup:** buka **Settings → Pages → Build and deployment → Source: GitHub Actions**. Token workflow tidak diizinkan membuat situs Pages sendiri, jadi saklar ini harus dinyalakan sekali oleh pemilik repo; setelah itu setiap push ke `main` langsung tayang. Workflow menjalankan uji JavaScript, menyalin isi `web/` (tanpa folder `tests/`) ke `_site/`, lalu mengunggahnya sebagai artefak Pages — tanpa Jekyll, tanpa build step.

Di mode statis, browser memanggil Open-Meteo, RainViewer, Photon, dan CARTO langsung (semuanya publik, tanpa API key). Yang tidak tersedia hanyalah proxy `/api/*` milik `server.py`, sehingga:

- Peringatan resmi tidak tampil dalam mode statis murni: NWS dan GDACS sama-sama diambil lewat proxy `server.py` (butuh User-Agent dan menghindari CORS).
- Bila jaringan diblokir, tayangan otomatis memakai data demo.

Semua path aset relatif, jadi situs tetap benar di sub-path `/<nama-repo>/`. Ingin punya Pages sendiri? Fork repo, nyalakan **Settings → Pages → Source: GitHub Actions** sekali, lalu jalankan workflow-nya.

### Tanpa server?

Front-end berupa modul ES, jadi perlu disajikan lewat HTTP. `file://` tidak didukung untuk memuat data langsung, tapi halaman tetap terbuka dengan data demo. `python3 server.py` atau GitHub Pages sudah cukup.

---

## Cara pakai

1. Pilih bahasa **Indonesia** atau **English**.
2. Cari lokasi — ketik nama kota, kecamatan, kode pos, alamat, atau koordinat `-2.99,104.75`. Pencarian memakai **GeoNames** (plus Open-Meteo dan Photon sebagai pelengkap) dan berlaku global. Bila ada beberapa tempat yang cocok, daftar hasil muncul dan Anda **memilih sendiri** — hasil pertama tidak lagi dipilih diam-diam. Bisa juga klik **Lokasi saya**, atau **Peta** lalu klik titik mana pun di peta — cara ini tidak butuh izin lokasi sama sekali.
3. Atur satuan, durasi tayangan, dan musik.
4. Pilih **Narasi suara** bila ingin suara — 60+ suara dalam 27 bahasa, dari Indonesia (Gadis, Ardi) sampai Jepang, Arab, dan Turki.
5. Klik **Mulai tayangan**.

> Geolokasi bisa gagal walau izin sudah diberikan: halaman di dalam iframe (misalnya pratinjau di dalam aplikasi lain) diblokir peramban, dan di komputer tanpa layanan lokasi sistem Chrome melaporkan *denied* meski situsnya diizinkan. Tombol **Lokasi saya** mencoba dua kali (perkiraan jaringan, lalu GPS), lalu **memperkirakan kota dari koneksi (IP)**, lalu — bila jaringan sama sekali tidak terjangkau — **dari zona waktu perangkat**. Ketiga-tiganya diberi label jujur sebagai perkiraan.
>
> Pencarian lokasi lewat IP dijalankan **oleh server** (`/api/iplocate`), bukan oleh halaman, karena peramban di mesin dengan proxy yang mengganti sertifikat (atau penyimpanan akar sertifikat yang usang) menolak setiap layanan HTTPS publik dengan `ERR_CERT_AUTHORITY_INVALID` — izin tidak bisa memperbaikinya. Server di belakang halaman biasanya masih bisa. Pesan galat tetap menyertakan tombol **Peta** (satu klik) dan tautan **Buka di tab baru** untuk kasus iframe.

Saat tayangan berjalan:

| Tombol | Fungsi |
| --- | --- |
| `F` | Layar penuh |
| `S` | Kembali ke pengaturan |
| `M` | Nyalakan/matikan musik |
| `R` | Buka panel rekam, atau hentikan rekaman yang sedang jalan |
| Klik logo TWC | Aktifkan/matikan pengulangan |

URL langsung juga didukung:

```text
http://localhost:8000/?lat=-2.9909&lon=104.7565&name=Palembang
http://localhost:8000/?place=Bandung
```

---

## Siaran langsung (`.m3u8`)

Selain merekam ke berkas, repo ini bisa **menyiarkan tayangan sebagai HLS** — `.m3u8` yang
dipakai pemutar video mana pun. Tidak ada layar yang direkam: Chromium me-render halaman
tanpa jendela, frame-nya diambil lewat DevTools, lalu ffmpeg mengubahnya menjadi segmen.

Butuh dua program di luar Python:

```bash
# Debian/Ubuntu
sudo apt install ffmpeg chromium
# macOS
brew install ffmpeg && brew install --cask google-chrome
```

Cek dulu, lalu jalankan:

```bash
python3 stream.py --check      # menampilkan ffmpeg/Chromium yang ditemukan
python3 stream.py              # mulai siaran
```

Keluaran:

```text
IntelliStar 1.15.0 live
  page    : http://127.0.0.1:8000/?lat=-2.9909&lon=104.7565&name=Palembang&autostart=1
  stream  : http://localhost:8090/live.m3u8
  player  : http://localhost:8090/
  encoder : 1920x1080 @ 24 fps, 4000k, 4s segments
  stop    : Ctrl+C
```

Menonton:

| Cara | Perintah |
| --- | --- |
| Halaman pemutar bawaan | buka `http://localhost:8090/` |
| VLC | **Media → Open Network Stream** → `http://<host>:8090/live.m3u8` |
| ffplay | `ffplay http://localhost:8090/live.m3u8` |
| Safari / iOS | buka URL `.m3u8` langsung (HLS didukung bawaan) |
| Chrome/Firefox | halaman pemutar memuat `hls.js` dari `web/vendor/hls/` |

Opsi yang sering dipakai:

```bash
python3 stream.py --place "Jakarta" --lat -6.2 --lon 106.8   # kota yang disiarkan
python3 stream.py --visual gen1          # classic (default), xd, atau gen1
python3 stream.py --fps 30 --bitrate 6000k --segment 2       # lebih halus / latensi lebih kecil
python3 stream.py --hls-port 8080 --host 0.0.0.0             # port lain, bisa diakses jaringan
python3 stream.py --url http://localhost:8000                # siarkan app yang sudah jalan
python3 stream.py --duration 60                              # berhenti sendiri setelah 1 menit
```

Berkas playlist dan segmen ditulis ke `.live/` (sudah masuk `.gitignore`); setelah
siaran berhenti, playlist ditutup dengan `#EXT-X-ENDLIST` sehingga potongan terakhir
tetap bisa diputar. Di Docker, pakai image khusus siaran:

```bash
docker build -f Dockerfile.stream -t intellistar-live .
docker run --rm -p 8090:8090 intellistar-live
```

Catatan: stream membawa **video saja** (`-an`), karena suara narasi dimainkan browser
dan tidak ikut tertangkap. Butuh versi bersuara? Rekam lewat tombol **Rekam** dan
bagikan audio tab.

---

## Mode overlay (OBS Browser Source)

Tayangan bisa dipasang sebagai **grafis di atas siaran lain** — bukan halaman web
penuh. Tambahkan URL ini sebagai Browser Source di OBS (1920×1080):

```text
http://localhost:8000/?bg=transparent&chrome=0
```

- `bg=transparent` — latar foto dan warna halaman dilepas, jadi yang tersisa hanya
  panel, teks, dan LDL di atas alpha. Foto kamera/OBS di belakangnya tetap terlihat.
- `chrome=0` — seluruh tombol, layar setelan, panel rekam, dan notifikasi
  disembunyikan, dan tayangan **mulai sendiri** karena di sana tidak ada yang bisa
  diklik. Kursor juga disembunyikan.
- `overlay=1` — jalan pintas untuk keduanya sekaligus.
- `start=1` — mulai otomatis tanpa menyembunyikan kontrol (berguna untuk tautan
  bagikan dan layar kedua).

Untuk siaran menerus (24/7), ada panduan terpisah:
**[docs/streaming-24jam.md](docs/streaming-24jam.md)** — pilihan platform gratis,
setelan OBS yang dipakai, cara menjaga siaran tetap hidup, dan checklist sebelum
tayang.

Untuk teks di luar kanvas (Stream Deck, `text_gdiplus`, widget lain), server
menyediakan satu rekaman JSON ringkas:

```bash
curl "http://localhost:8000/api/now.json?lat=-2.9909&lon=104.7566&lang=id&name=Palembang"
```

```json
{
  "ok": true,
  "place": { "name": "Palembang", "lat": -2.9909, "lon": 104.7566 },
  "observed": "2026-12-11T21:00",
  "temperature": { "c": 27.4, "f": 81.3 },
  "condition": { "code": 2, "label": "Berawan Sebagian", "label_other": "Partly Cloudy", "icon": "nt_partlycloudy" },
  "wind": { "kmh": 8.0, "mph": 5.0, "compass": "SE" },
  "pressure": { "hpa": 1009.4, "inhg": 29.81 },
  "today": { "high": { "c": 31.0, "f": 87.8 }, "low": { "c": 24.0, "f": 75.2 } }
}
```

Celsius dan Fahrenheit selalu dikirim bersama, label kondisi tersedia dalam
Indonesia dan English sekaligus, dan bacaan yang tidak dikirim sumbernya tetap
`null` — tidak pernah menjadi nol. Label serta ikonnya **sama persis** dengan yang
dicetak tayangan, karena `tools/gen_nowjson.py` menyalinnya dari `web/js/i18n.js`
dan `web/js/weather.js`, lalu `tests/test_nowjson.py` memeriksa keduanya tetap
cocok.

---

## Sumber data & mode demo

- **Prakiraan & geocoding:** [Open-Meteo](https://open-meteo.com/) — gratis, tanpa kunci API.
- **Pencarian cadangan:** [Photon](https://photon.komoot.io/) (kode pos/alamat) dan daftar kota bawaan.
- **Reverse geocoding:** [BigDataCloud](https://www.bigdatacloud.com/).
- **Radar:** [RainViewer](https://www.rainviewer.com/) + peta [CARTO](https://carto.com/) / [OpenStreetMap](https://www.openstreetmap.org/).
- **Peringatan AS:** [api.weather.gov](https://www.weather.gov/documentation/services-web-api) (CAP resmi, termasuk kode wilayah SAME).
- **Peringatan sedunia:** [GDACS](https://www.gdacs.org/) — RSS publik tanpa kunci untuk siklon tropis, banjir, kebakaran, gempa, dan gunung berapi.
- **Narasi suara:** suara neural **Microsoft Edge Read Aloud** (tanpa kunci API; bukan API resmi, lihat [NOTICE.md](NOTICE.md)), **[VT] James dari EAS Tools**, dan **Google Translate TTS** sebagai cadangan.
- **CAP international:** [Filtered Alert Hub (alert-hub.org)](https://www.alert-hub.org/fah) — feed RSS `cap-alerts.s3.amazonaws.com/unfiltered/rss.xml` yang mengumpulkan CAP dari 150+ negara; setiap dokumen CAP dibaca geometri (polygon/circle) dan tingkat keparahannya.

Alur pengambilan data:

1. Browser mencoba Open-Meteo **langsung** (CORS didukung).
2. Jika gagal, browser meminta proxy lokal `/api/forecast` (server menyimpan cache 5 menit).
3. Jika keduanya gagal, emulator memakai **mode demo** dan menampilkan badge `MODE DEMO · DATA CONTOH`.

Peringatan cuaca resmi NWS hanya mencakup Amerika Serikat. Untuk bahaya besar di seluruh dunia
aplikasi menambahkan sumber kedua, GDACS, yang diambil dari feed RSS publik lalu disaring ke
radius 750 km dari lokasi. Kedua sumber digabung dan diurutkan menurut tingkat keparahan
(Extreme → Severe → Moderate → Minor), sehingga halaman peringatan tetap tampil di luar AS
bila ada siklon, banjir besar, atau gempa di sekitar lokasi.

Untuk negara di luar Amerika Serikat, aplikasi memakai **CAP dari Filtered Alert Hub**: feed global
disaring berdasarkan kode negara lokasi, lalu tiap dokumen CAP (mis. BMKG, BoM, MeteoAlarm) dibaca
polygon/circle-nya sehingga hanya peringatan yang benar-benar mencakup lokasi yang ditampilkan.

Setiap peringatan ditampilkan seperti produk EAS sungguhan: kode peristiwa tiga huruf
(mis. `TOR`), tingkat keparahan, pengirim, masa berlaku, arahan resmi, dan header SAME
`ZCZC-WXR-EEE-PSSCCC+TTTT-JJJHHMM-LLLLLLLL-` yang disusun dari waktu berlaku dan kode
wilayah CAP. Bila layanan sedang tidak menyediakan peringatan, halaman ini dilewati.

Dua keadaan itu sulit dilihat pada hari biasa, jadi layar setelan punya bagian **Pratinjau tayangan**:

- **Mode demo · data contoh** — siaran memakai data contoh, tanpa menunggu jaringan. Badge
  `MODE DEMO · DATA CONTOH` tetap tampil.
- **Mode peringatan · satu contoh** — satu peringatan contoh disuntikkan ke tayangan, ditandai
  `CONTOH` di judul, bar EAS, dan sumbernya (callsign `SAMPLE01`), sehingga halaman peringatan
  dan bar EAS bisa diperiksa walaupun tidak ada peringatan sungguhan.

Keduanya disimpan bersama setelan lain dan berlaku saat tayangan dimulai.

---

## Struktur repo

```text
.
├── server.py                  # entry point: python3 server.py
├── stream.py                  # entry point siaran langsung: python3 stream.py
├── intellistar/
│   ├── hls.py                 # perintah ffmpeg, playlist HLS, server pemutar :8090
│   ├── screencast.py          # frame browser lewat CDP Page.startScreencast
│   ├── upstream.py            # klien Open-Meteo + NWS, cache TTL, validasi
│   ├── tts.py                 # katalog suara + rantai cadangan Edge → EAS → Google
│   ├── edgetts.py             # WebSocket RFC 6455 mini + protokol suara neural Edge
│   ├── nowjson.py             # /api/now.json: satu rekaman cuaca ringkas
│   └── webapp.py              # server HTTP: static + /api/*
├── web/
│   ├── index.html             # kanvas tayangan + layar pengaturan
│   ├── css/                   # gaya asli IntelliStar + scene/setup,
│   │                          #   skin visual (xd.css, gen1.css) dan lite.css
│   ├── assets/                # ikon kondisi, logo, grafis timeline, latar
│   ├── fonts/                 # Akko Pro (dari proyek upstream)
│   ├── images/gen1/           # panel & LDL asli dari intellistar-1 (GPL-3.0)
│   ├── js/
│   │   ├── app.js             # mesin tayangan & kontrol UI
│   │   ├── weather.js         # logika murni: WMO → ikon/teks/narasi/satuan
│   │   ├── demo.js            # generator cuaca contoh deterministik
│   │   ├── flavors.js         # port flavor/segment renderE
│   │   ├── api.js             # Open-Meteo, geocoding, radar, alerts
│   │   ├── alerts.js          # kode SAME, header ZCZC, urutan keparahan
│   │   ├── tts.js             # narasi suara dari layanan awan
│   │   ├── scene.js           # latar cuaca CSS
│   │   ├── radar.js           # peta Leaflet + RainViewer
│   │   ├── regional.js        # halaman peta regional
│   │   ├── record.js          # screen capture + komposisi kanvas + MediaRecorder
│   │   ├── perf.js            # mode ringan / deteksi perangkat
│   │   ├── music.js           # musik generatif Web Audio
│   │   ├── places.js          # daftar kota offline
│   │   ├── i18n.js            # kamus Indonesia/English + penggabung paket bahasa
│   │   ├── lang-packs.js      # teks tayangan Español, Português, 日本語
│   │   ├── eas.js             # nada perhatian EAS (dua osilator)
│   │   ├── snapshot.js        # bingkai → PNG 1920×1080
│   │   ├── share.js           # setelan ↔ URL (tautan bagikan, sumber OBS)
│   │   ├── rotation.js        # rotasi 2–3 kota
│   │   ├── voices.js          # katalog suara (dibuat tools/voices_js.py)
│   │   ├── narration.js       # narasi mengikuti bahasa suara
│   │   ├── pronounce.js       # nama kota dieja untuk suara non-Indonesia
│   │   ├── timing.js          # lama halaman tampil, mengikuti panjang TTS
│   │   └── narration-packs-*.js # 29 naskah bahasa (15 kalimat + 29 kondisi)
│   ├── live.html              # halaman pemutar siaran langsung
│   ├── sw.js                  # service worker (offline & pembaruan)
│   ├── manifest.webmanifest   # manifest PWA
│   ├── icons/                 # ikon hasil tools/gen_icons.py
│   ├── tests/                 # uji Node (logika cuaca, flavor, demo)
│   ├── vendor/hls/            # hls.js 1.7.5 light (Apache-2.0)
│   └── vendor/leaflet/        # Leaflet 1.9.4 (BSD-2-Clause)
├── tests/                     # uji Python (server & upstream)
├── docs/                      # arsitektur & catatan sumber
├── .github/workflows/pages.yml # deploy statis ke GitHub Pages
├── Dockerfile
├── Dockerfile.stream          # image app + ffmpeg + Chromium untuk siaran
├── NOTICE.md
└── LICENSE
```

---

## Pengujian

```bash
npm test          # JavaScript + Python
npm run test:js   # node --test web/tests/*.test.mjs
npm run test:py   # python3 -m unittest discover -s tests -t . -v
```

Cakupan uji:

- Pemetaan 28 kode cuaca WMO ke ikon siang/malam dan teks Indonesia/English.
- Konversi satuan (Celsius/Fahrenheit, km/jam/mph, hPa/inHg, km/mil).
- Penyusunan view model dari respons Open-Meteo, termasuk narasi dan prakiraan malam.
- Pemilihan jam observasi, kondisi malam terburuk, dan label hari.
- Generator demo: deterministik, bentuk data sama dengan Open-Meteo, responsif terhadap musim.
- Flavor renderE: urutan segmen siang/malam, alert, compact, storm.
- Pencarian offline dan fallback berantai.
- Server: static, MIME, traversal, 404, `/api/health`, validasi, dan kegagalan upstream → 502 dengan penanda demo.
- Klien upstream: cache, validasi koordinat, normalisasi geocoding, alert AS.
- Narasi: katalog suara, pemetaan bahasa untuk cadangan, pemotongan teks Google,
  resep token `Sec-MS-GEC`, SSML, kodek WebSocket (frame, masking, ping), dan satu
  handshake sungguhan melawan server socket lokal.
- Struktur markup: LDL, timeline, logo, badge, dan hint wajib berada di dalam kanvas
  `#render-frame` yang diskalakan, dan setiap tautan CSS/JS wajib membawa tag versi build.

---

## Batasan

- Setelan untuk **Español, Português, dan 日本語**: teks tayangan sudah diterjemahkan penuh, tetapi bagian setelan yang belum diterjemahkan tampil dalam English (bukan Indonesia).
- Font siaran (Akko Pro) tidak memuat huruf CJK; tayangan Jepang memakai font CJK bawaan sistem pembaca (Hiragino/Yu Gothic/Meiryo/Noto Sans JP). Di sistem tanpa font CJK sama sekali, huruf Jepang tampil sebagai kotak.
- Halaman **Setahun yang Lalu** memerlukan jaringan untuk arsip Open-Meteo; dalam mode demo nilainya dihasilkan dari data contoh.
- Ini **emulator penggemar**, bukan rekreasi piksel-per-piksel IntelliStar 1. Model flavor dan alur tayangan terinspirasi renderE; tampilan memakai rekreasi IntelliStar 2013 dari intellistar-emulator.
- Peringatan cuaca resmi hanya untuk AS, dan hanya muncul bila dijalankan lewat `server.py` (butuh proxy).
- Radar memerlukan internet; jika gagal, halaman radar menampilkan panel "radar tidak tersedia" dan tayangan lanjut. Ubin radar asli berhenti di zoom 7 (batas API gratis RainViewer), jadi zoom lebih dalam menampilkan ubin yang diperbesar.
- Rekaman memakai screen capture peramban: Chrome/Edge/Firefox terbaru mendukungnya, dan audio hanya ikut bila "Bagikan audio tab" dicentang saat memilih tab. Safari mendukung MediaRecorder dengan batasan format (MP4). Bila peramban tidak mendukung, tombol rekam disembunyikan.
- Chrome menyembunyikan **tab yang sedang dibuka** dari daftar pilihan kecuali diminta; aplikasi kini memintanya secara eksplisit (`selfBrowserSurface: "include"` + `preferCurrentTab`), jadi tab IntelliStar muncul dan langsung terpilih.
- Halaman di dalam **iframe** tidak boleh memakai screen capture sama sekali kecuali embedder menulis `allow="display-capture"`; tanpa itu pemilih tab **tidak pernah muncul**. Di situ panel rekam menjelaskan keadaannya dan menyediakan tombol **Buka di tab baru** (satu klik), bukan tombol yang seolah mati.
- Siaran langsung memerlukan **ffmpeg** dan **Chromium/Chrome** di mesin yang menjalankan `stream.py`; keduanya bukan dependensi Python, jadi image `Dockerfile` biasa tidak memuatnya (gunakan `Dockerfile.stream`). Stream berisi video saja — audio narasi tidak ikut disiarkan.
- Narasi suara memakai tiga layanan publik tanpa kunci API. Yang utama, suara neural Microsoft Edge, adalah layanan internal Microsoft (bukan API resmi) — bisa berubah sewaktu-waktu, jadi narasi punya cadangan berantai: Edge → Google Translate pada bahasa yang sama, dan suara [VT] James → Google English. Bila semuanya gagal, muncul pemberitahuan dan tayangan tetap berjalan tanpa suara.
- Peta dasar radar memakai ubin Esri (gratis untuk penggunaan non-komersial) karena ubin raster CARTO sejak 2026 menampilkan tanda "API KEY REQUIRED".
- Kualitas data bergantung pada Open-Meteo (model prakiraan global, resolusi lokal terbatas).

---

## Kredit & lisensi

Kode proyek ini dirilis di bawah [MIT License](LICENSE). Aset visual, font, dan merek memiliki ketentuan masing-masing — baca [NOTICE.md](NOTICE.md). Khusus `web/images/gen1/` berlaku **GPL-3.0** (lihat `web/images/gen1/README.md`).

- **qconrad/intellistar-emulator** (MIT, commit `7468bdd`, 2024-11-23): CSS, ikon kondisi, logo, grafis timeline, font Akko Pro, dan tata letak rekreasi IntelliStar 2013.
- **MistWeatherMedia/intellistar-1** (**GPL-3.0**): aset Visual Generasi 1 di `web/images/gen1/` — panel produk, template LDL biru, tab, dan banner. Hanya gambarnya yang dipakai; CSS-nya ditulis sendiri.
- **LeWolfYT/renderE** (commit `edd18c7`): inspirasi model produk `Local_*`, flavor/segmen, alert-first, dan crawl LDL. Tidak ada kode Python renderE yang disalin.
- **Leaflet** 1.9.4 (BSD-2-Clause), **Open-Meteo**, **RainViewer**, **Esri** (basemap), **OpenStreetMap**, **Photon**, **BigDataCloud**, **NWS**, **Google Translate TTS** (narasi suara).
- The Weather Channel, Local on the 8s, dan IntelliStar adalah merek dagang pemiliknya masing-masing. Proyek ini tidak berafiliasi dengan TWC.
