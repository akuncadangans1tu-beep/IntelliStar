# Notices, credits and third-party rights

This repository is a fan-made, educational emulator. It is **not affiliated
with, endorsed by, or sponsored by The Weather Channel (TWC)**. "The Weather
Channel", "Local on the 8s", "IntelliStar", the TWC logo and the Local 8 logo
are trademarks of their respective owners. They are used here only to
recreate the look of the original broadcast for private, non-commercial and
educational use.

The MIT license in [LICENSE](LICENSE) covers the original source code of this
repository. It does **not** automatically grant rights to third-party
trademarks, fonts, logos or data.

---

## MistWeatherMedia/intellistar-1 — Visual Generasi 1 assets

`web/images/gen1/*` (product panel artwork, the blue LDL template, tabs and
banners) is copied from
[MistWeatherMedia/intellistar-1](https://github.com/MistWeatherMedia/intellistar-1)
(`webroot/images/`), which is released under **GNU GPL v3.0**. Those files are
therefore **GPL-3.0, not MIT**; the full text ships as
`web/images/gen1/LICENSE`. The MIT license at the root of this repository does
not apply to that directory.

The sky background this skin uses (`web/assets/backgrounds/gen1-sky.jpg`) is **original work
generated for this project** and stays under the MIT license.

Only the artwork is reused. No JavaScript or CSS from that project is copied —
`web/css/gen1.css` is written for this app, using colour values read from
`intellistar-32-2009.css` (with attribution).

---

## qconrad/intellistar-emulator

Large parts of the visual layer come from
[qconrad/intellistar-emulator](https://github.com/qconrad/intellistar-emulator)
at commit `7468bdde1fe78246cbd3b903fb10f86e411acb20` (2024-11-23):

- `web/css/*.css` — the original IntelliStar 2013 page, timeline, information
  bar, forecast, radar and crawl styles (with adjustments in
  `scene.css`, `setup.css` and `extras.css`).
- `web/assets/icons/conditions/*` — weather condition icons.
- `web/assets/logos/*` — TWC, Local 8 and favicon artwork.
- `web/assets/timeline/*` — thermometer, radar, calendar and week graphics.
- `web/fonts/akkopro-*` — Akko Pro Thin/Light.
- The 1920×1080 broadcast layout that the new sequence engine drives.

Its MIT license is reproduced below:

```
MIT License

Copyright (c) 2017 qconrad

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Fonts

The bundled Akko Pro font files were included by the upstream project. Akko
is a commercial typeface; its license is not granted by this repository. If
you redistribute this project, either verify your own font license or replace
`web/fonts/*` with a typeface you are allowed to redistribute.

### TWC artwork

The TWC and Local 8 logo SVGs, condition icon set and timeline graphics are
included for visual fidelity in a fan project. They are not covered by the
MIT license of the code.

---

## LeWolfYT/renderE

[renderE](https://github.com/LeWolfYT/renderE) (commit
`edd18c7462e619296cf241e87c6efbe8383748dc`) is an open-source IntelliStar 1
renderer written in Python and raylib. No renderE source code is vendored or
copied here. What was ported is the **presentation model** described in
[docs/arsitektur.md](docs/arsitektur.md):

- the idea of `Local_*` presentation products,
- flavors/segment playlists with fixed durations,
- alert-first sequencing,
- the lower-display-line crawl used alongside the main pages.

renderE did not declare a license file at the time this project was written;
please consult its repository before reusing any of its code or assets.

---

## Data and services

| Service | Use | Terms / attribution |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) | Forecast, current conditions, geocoding | Free API; data CC BY 4.0. Credit: "Weather data by Open-Meteo". |
| [Photon](https://photon.komoot.io/) | Address / postal-code geocoding fallback | Data © OpenStreetMap contributors, ODbL. |
| [BigDataCloud](https://www.bigdatacloud.com/) | Reverse geocoding | Free client-side endpoint. |
| [RainViewer](https://www.rainviewer.com/) | Global radar tiles | Free public API; attribution required. |
| [CARTO](https://carto.com/) basemaps | Dark basemap | © OpenStreetMap contributors, © CARTO. |
| [OpenStreetMap](https://www.openstreetmap.org/) | Map data | ODbL. |
| [NWS / weather.gov](https://www.weather.gov/documentation/services-web-api) | US weather alerts | Public domain US government data. |
| [Leaflet](https://leafletjs.com/) | Map library | BSD-2-Clause; license in `web/vendor/leaflet/LICENSE`. |

The demo generator, the Indonesian translations, the sequence engine, the
server and all original JavaScript/Python code in this repository are original
work released under the MIT license in [LICENSE](LICENSE).

`web/assets/backgrounds/landscape.jpg` was generated for this project with an
image model and is distributed under the same MIT license as the original code.

## Peta dasar radar

Halaman radar memakai ubin peta *World Dark Gray Canvas* dari **Esri**
(`server.arcgisonline.com`), tersedia tanpa kunci API untuk penggunaan
non-komersial, dengan atribusi Esri/HERE/Garmin/OpenStreetMap. Ubin raster
CARTO tidak dipakai lagi karena sejak 2026 mewajibkan kunci API dan
menampilkan tanda air "API KEY REQUIRED".

## Narasi suara

Tiga penyedia, semuanya tanpa kunci API dan tanpa biaya:

1. **Suara neural Microsoft Edge** (utama). Suara "Read Aloud" milik Edge —
   terdengar alami, 300+ suara dalam 75+ bahasa termasuk Indonesia
   (`id-ID-ArdiNeural`, `id-ID-GadisNeural`), Jawa (`jv-ID`), dan Sunda
   (`su-ID`). Protokolnya sama dengan pustaka `edge-tts`; di sini
   diimplementasikan ulang memakai pustaka standar Python tanpa dependensi.
   Audio dirender oleh server dan dikirim sebagai MP3. **Ini layanan internal
   Microsoft, bukan API resmi**: tidak ada SLA, tidak ada kuota tertulis, dan
   Microsoft dapat menutup atau mengubahnya kapan saja. Untuk produk komersial
   pakailah Azure Speech resmi.
2. **[VT] James dari EAS Tools** (`wagspuzzle.space`, VoiceText) — tetap
   tersedia sebagai pilihan; batasnya 50 permintaan berhasil per IP per hari.
3. **Google Translate** (`translate_tts`) — cadangan terakhir: banyak bahasa,
   tapi terdengar kaku. Bukan layanan resmi Google dan dapat membatasi
   permintaan.

Bila penyedia pertama menolak, narasi turun satu tingkat dalam bahasa yang sama,
lalu tetap berjalan tanpa suara sebagai upaya terakhir. Tidak ada audio yang
disimpan ke disk; hasil render hanya di-cache di memori server selama beberapa
jam.
