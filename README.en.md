# IntelliStar

[![Deploy GitHub Pages](https://github.com/akuncadangans1tu-beep/IntelliStar/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/akuncadangans1tu-beep/IntelliStar/actions/workflows/pages.yml)
**▶ [Open the live broadcast](https://akuncadangans1tu-beep.github.io/IntelliStar/)** · no install, just open it in a browser.

**Bahasa Indonesia:** [README.md](README.md) · **English** (this file)

A **Local on the 8s** emulator in the style of The Weather Channel, rebuilt as a web app. It
supports **Bahasa Indonesia** fully and fetches **current weather for any place on Earth** — not
just US ZIP codes.

The project draws on two sources of inspiration:

- **[qconrad/intellistar-emulator](https://github.com/qconrad/intellistar-emulator)** — the visual
  recreation of IntelliStar (2013 style): layout, CSS, condition icons, logo, and timeline graphics.
- **[LeWolfYT/renderE](https://github.com/LeWolfYT/renderE)** — a Python/raylib IntelliStar 1
  renderer. Its presentation model (`Local_*` products, flavors/segments, alerts first, LDL crawl)
  is ported to the web broadcast engine here.

> A fan project for educational purposes. Not affiliated with The Weather Channel. See
> [NOTICE.md](NOTICE.md).

---

## Features

| Feature | Description |
| --- | --- |
| Bahasa Indonesia | Every on-screen string, WMO condition name, forecast narration, wind direction, weekday name, 24-hour clock, and error message. English works too. |
| Broadcast languages | Five languages: **Indonesian, English, Español, Português, 日本語**. Everything that appears on air — page titles, the timeline, condition names, the lower display line, narration — is translated. The settings screen is complete in Indonesian and English; for the three new languages, untranslated settings fall back to English (never to Indonesian). |
| Location rotation | Up to **three towns taking turns**: one full loop per city, then the next. The ring is saved, duplicate towns are refused, and the town currently on air is marked. |
| A year ago today | A **A Year Ago Today** page: the same date last year — high, low, rainfall and the condition — from the Open-Meteo archive. When the archive is out of reach the page says so instead of showing zeroes. |
| Install & offline | A **manifest**, icons, and a **service worker**: the app installs to a home screen, and the broadcast still opens with no network at all (data falls back to demo). The cache is named after the build, so a new version replaces the old one without anyone being told to clear it. |
| Screenshot & link | **Screenshot** saves the frame as a 1920×1080 PNG; **Share** copies a link carrying the whole setup (place, language, units, skin, flavour, length, voice, switches) and reopens it exactly as it was. |
| Regional map | The **Regional** page shows the area around the chosen city (Esri tiles, no API key) with temperatures, condition icons, and neighbouring city names. The city list comes from OpenStreetMap/Overpass and every condition arrives in one Open-Meteo request. When the map service is unreachable the page shows a tidy note instead of an empty map. |
| Broadcast length | **60 / 90 / 120 seconds** (or the default). Every page is scaled proportionally and each is clamped to 5–18 seconds so nothing flashes past or drags. |
| Lower display line (LDL) | An IntelliStar 1 style bottom strip: scrolling text plus rotating observation blocks (temperature/feels-like, humidity/dew point, wind/gusts, pressure/visibility). Modes: **crawl + observation**, **observation only**, **crawl only**, or **off**. |
| Almanac & air quality | An **Almanac** page (sunrise/sunset, day length, UV index) and **Air Quality** (US EPA AQI with a colour per band) — two IntelliStar 1 staples. AQI data from Open-Meteo Air Quality, no API key. |
| Place search | **GeoNames** (no API key, just a username) combined with Open-Meteo Geocoding + Photon (ZIP codes/addresses), then ranked. You pick from the result list; large names still come first. |
| Global weather | Open-Meteo (no API key) for a city, district, or `lat,lon` coordinates. ZIP codes and addresses go through Photon when OpenStreetMap has them. Region names are recognised too: the 50 US states + DC and 34 Indonesian provinces (e.g. "Arizona" → Arizona, United States; "Jawa Barat" → Indonesia) using the regional capital's coordinates. There is a built-in offline search as well. |
| Location | Three ways to pick a place: **search** by name/postal code/coordinates, **My location** (browser geolocation plus reverse geocoding), and **Map** — click or drag a pin on the map, with no location permission and nothing to type. When the reverse geocoder is unavailable the name comes from the nearest built-in city, or from the coordinates themselves. |
| Global radar | RainViewer radar tiles over an **Esri** basemap (no API key — CARTO now requires one), two hours of animation, a location marker. The native tiles are capped at zoom 7 (RainViewer's free tier) and then upscaled by Leaflet, so the "Zoom Level Not Supported" box never appears. Graceful fallback when offline. |
| Voice narration (TTS) | **Microsoft Edge neural voices** rendered by the server — free, no API key, **60+ voices in 27 languages**. The whole catalogue ships with the page (`web/js/voices.js`), so even GitHub Pages offers every voice, not just four: Indonesian (Gadis, Ardi), Javanese (Siti, Dimas), Sundanese (Tuti, Jajang), English US/UK/AU/IN, Malay, Filipino, Thai, Vietnamese, Hindi, Tamil, Japanese, Korean, Mandarin, Spanish, French, German, Italian, Portuguese, Dutch, Swedish, Danish, Norwegian, Finnish, Polish, Czech, Turkish, Russian, Ukrainian, Arabic, Hebrew, Greek, Romanian, Hungarian. Narration is **always in the language of the chosen voice** — 29 languages carry their own script, so a Japanese voice reads Japanese rather than English. The **[VT] James voice from EAS Tools** (50 requests/day) is still selectable. When a provider is unreachable, narration drops to the fallback voice in the same language. Narration follows the page (Now, Today, Tonight, Tomorrow, 7-Day, Radar, alerts) and the music ducks automatically while the narrator speaks. |
| Light mode | Turns on automatically on older devices (≤ 4 cores, small RAM, `prefers-reduced-motion`, or Data Saver) and can be enabled by hand. It disables background animation, blur, large shadows, count-up numbers, and trims radar frames. |
| Sky follows the weather | The black and white visuals use a **photograph** that changes with the conditions of the page on screen: clear, partly cloudy, overcast, rain, storm, snow or fog — each with a day and a night frame. Changing pages changes the sky, with a 0.9 s crossfade, and a day frame standing in at night is graded down. Generation 1 keeps its own flat sky. |
| Light on load | Leaflet (140 KB) is only fetched when the radar page first appears, the broadcast fonts use `font-display: swap`, and the 1080p background is not rendered while the setup screen is open. |
| Demo mode | When the weather services are unreachable, realistic sample data is generated deterministically so every page can still play. |
| Full broadcast | Greeting, Now, Radar, Today, Tonight, Tomorrow, Tomorrow Night, 7-Day Forecast, a running crawl, the timeline, and the ending. |
| Visuals | Three choices on the landing page: **Visual Hitam** (dark translucent panel over a photo), **Visual Putih** (bright frosted panel, navy type, amber accents — IntelliStar 2 XD), and **Visual Generasi 1** (IntelliStar 1: bright sky, white product title over the photo with a white rule, a city-name strip, a light product panel **the same size as Visual Putih's** (1235×590), centred, with a 14 px gap above the LDL, then the blue LDL with its NOW tab, city name, readings, clock/temperature plates, and the weather.com + TWC mark block inside its right end, with no segment tab strip). The choice is saved and can be changed at any time. |
| LDL | The reading bar along the bottom: a small label above a large number. It is never truncated — if the text is too long, the type scales down instead. |
| Broadcast flavors | Automatic (day/night), Full, Compact, and Storm Focus — a port of renderE's flavor concept. |
| Alerts | Three sources: NWS (US), GDACS (global hazards within 750 km), and **international CAP from the [Filtered Alert Hub](https://www.alert-hub.org/fah)** for other countries. Sorted by severity, complete with SAME event codes and `ZCZC` headers. |
| Recording | The **Record** button (or `R`) saves the broadcast to a file: pick **quality** (1080p/720p/480p), **fps** (24/30/60), **video and sound** or **sound only**, **format** (automatic/WebM/MP4 — whatever the browser cannot write is disabled), and a **time limit** (none, 1–10 minutes). It records the tab through screen capture and crops the picture to the 16:9 canvas, so the file holds the broadcast and none of the app's buttons. The file name carries the city and the time, e.g. `IntelliStar-Palembang-20261211-134507.webm`. |
| Live stream | `python3 stream.py` broadcasts the show as real **HLS**: a `live.m3u8` playlist plus `.ts` segments that play in VLC, ffplay, Safari, or the built-in player at `http://localhost:8090/`. It captures the canvas render, not the screen — see [Live stream](#live-stream-m3u8). |
| Music | Background jazz and jingles synthesised with the Web Audio API — no large audio files. Want your own song? Drop an audio file on the landing page (or click the **Your own music** box): it loops for the whole broadcast instead of the built-in track, and is kept on the device (IndexedDB) so the next show still has it — it is never uploaded anywhere. |
| Units | Metric (default) or imperial. |
| No dependencies | The server uses only the Python 3 standard library. |

---

## Running

You need **Python 3.10+** (no `pip install` of any kind).

```bash
git clone https://github.com/akuncadangans1tu-beep/IntelliStar.git
cd IntelliStar
python3 server.py
```

Open <http://localhost:8000>.

Other options:

```bash
python3 server.py --port 8080        # a different port
PORT=3000 python3 server.py          # via an environment variable
python3 server.py --host 127.0.0.1   # local only
INTELLISTAR_GEONAMES_USER=my_account python3 server.py   # your own GeoNames username
```

Search uses GeoNames. Without configuration the server proxy falls back to GeoNames' built-in
`demo` account, which has a small quota; for regular use create a free account at
<https://www.geonames.org/login> and set `INTELLISTAR_GEONAMES_USER`.

### Docker

```bash
docker build -t intellistar .
docker run --rm -p 8080:8000 intellistar
# open http://localhost:8080
```

### GitHub Pages (no server at all)

The repo also runs as a purely static site on GitHub Pages:

**<https://akuncadangans1tu-beep.github.io/IntelliStar/>**

Deployment is automatic via the [`.github/workflows/pages.yml`](.github/workflows/pages.yml)
workflow whenever `main` changes (or manually from **Actions → Deploy GitHub Pages → Run
workflow**). Pull requests only run the *build* stage; only `main` deploys.

Pages is already live for this repo. A fresh fork needs **one-time setup:** open **Settings →
Pages → Build and deployment → Source: GitHub Actions**. The workflow token is not allowed to
create a Pages site itself, so the owner has to flip that switch once; after that every push to
`main` ships immediately. The workflow runs the JavaScript tests, copies the contents of `web/`
(without the `tests/` folder) into `_site/`, and uploads it as a Pages artifact — no Jekyll, no
build step.

In static mode the browser calls Open-Meteo, RainViewer, Photon, and CARTO directly (all public,
no API keys). The only thing missing is the `/api/*` proxy from `server.py`, which means:

- Official alerts do not appear in pure static mode: both NWS and GDACS are fetched through the
  `server.py` proxy (it needs a User-Agent and avoids CORS).
- If the network is blocked, the broadcast falls back to demo data automatically.

All asset paths are relative, so the site keeps working under the sub-path `/<repo-name>/`. Want
Pages of your own? Fork the repo, enable **Settings → Pages → Source: GitHub Actions** once, then
run the workflow.

### No server?

The front end is an ES module, so it has to be served over HTTP. `file://` is not supported for
live data, though the page still opens with demo data. `python3 server.py` or GitHub Pages is
enough.

---

## How to use

1. Pick the language, **Bahasa Indonesia** or **English**.
2. Search for a location — type a city, district, ZIP code, address, or coordinates such as
   `-2.99,104.75`. The search uses **GeoNames** (plus Open-Meteo and Photon as supplements) and is
   global. When several places match, a result list appears and **you** choose — the first hit is
   no longer picked silently. You can also click **My location**, or **Map** and click anywhere on
   the map — that route needs no location permission at all.
3. Set the units, broadcast length, and music.
4. Choose **Voice narration** if you want sound — 60+ voices in 27 languages, from Indonesian (Gadis, Ardi) to Japanese, Arabic, and Turkish.
5. Click **Start broadcast**.

> Geolocation can fail even with permission granted: the browser blocks it when the page is
> embedded in an iframe (for example a preview inside another app), and a computer with no system
> location service reports *denied* even for an allowed site. **My location** tries twice (a coarse
> network fix, then a fresh accurate one), then **estimates the city from the connection (IP)**,
> then — when the network is unreachable as well — **from the device time zone**. All three are
> labelled as estimates.
>
> The IP lookup is made **by the server** (`/api/iplocate`), not by the page: on a machine behind a
> proxy that re-signs TLS (or with a stale root store) the browser refuses every public HTTPS host
> with `ERR_CERT_AUTHORITY_INVALID`, and no permission fixes that, while the server behind the page
> usually still gets through. The error message keeps a **Map** button (one click) and an **Open in
> a new tab** link for the iframe case.

While the broadcast is running:

| Key | Action |
| --- | --- |
| `F` | Fullscreen |
| `S` | Back to settings |
| `M` | Toggle music |
| `R` | Open the recording panel, or stop a running take |
| Click the TWC logo | Toggle the loop |

Direct URLs work too:

```text
http://localhost:8000/?lat=-2.9909&lon=104.7565&name=Palembang
http://localhost:8000/?place=Bandung
```

---

## Live stream (`.m3u8`)

Besides saving a file, the repo can **broadcast the show as HLS** — a `.m3u8` that any video
player understands. Nothing on screen is recorded: Chromium renders the page without a window,
its frames are pulled through DevTools, and ffmpeg turns them into segments.

Two programs outside Python are required:

```bash
# Debian/Ubuntu
sudo apt install ffmpeg chromium
# macOS
brew install ffmpeg && brew install --cask google-chrome
```

Check first, then start:

```bash
python3 stream.py --check      # shows which ffmpeg/Chromium was found
python3 stream.py              # go live
```

Output:

```text
IntelliStar 1.15.0 live
  page    : http://127.0.0.1:8000/?lat=-2.9909&lon=104.7565&name=Palembang&autostart=1
  stream  : http://localhost:8090/live.m3u8
  player  : http://localhost:8090/
  encoder : 1920x1080 @ 24 fps, 4000k, 4s segments
  stop    : Ctrl+C
```

Watching:

| How | Command |
| --- | --- |
| Built-in player page | open `http://localhost:8090/` |
| VLC | **Media → Open Network Stream** → `http://<host>:8090/live.m3u8` |
| ffplay | `ffplay http://localhost:8090/live.m3u8` |
| Safari / iOS | open the `.m3u8` URL directly (native HLS) |
| Chrome/Firefox | the player page loads `hls.js` from `web/vendor/hls/` |

Options you will reach for often:

```bash
python3 stream.py --place "Jakarta" --lat -6.2 --lon 106.8   # the city being broadcast
python3 stream.py --visual gen1          # classic (default), xd, or gen1
python3 stream.py --fps 30 --bitrate 6000k --segment 2       # smoother / lower latency
python3 stream.py --hls-port 8080 --host 0.0.0.0             # another port, reachable on the network
python3 stream.py --url http://localhost:8000                # stream an app that is already running
python3 stream.py --duration 60                              # stop by itself after a minute
```

The playlist and segments are written to `.live/` (already in `.gitignore`); when the run ends the
playlist is closed with `#EXT-X-ENDLIST`, so the last part stays playable. In Docker, use the
broadcast image:

```bash
docker build -f Dockerfile.stream -t intellistar-live .
docker run --rm -p 8090:8090 intellistar-live
```

Note: the stream is **video only** (`-an`), because narration is played by the browser and is not
captured. Want sound? Record with the **Record** button and share the tab's audio.

---

## Overlay mode (OBS Browser Source)

The broadcast can also be a **graphic over someone else's stream** instead of a
full page. Add this URL as an OBS Browser Source (1920×1080):

```text
http://localhost:8000/?bg=transparent&chrome=0
```

- `bg=transparent` — the photo backdrop and page colour step aside, so only the
  panels, type and LDL remain, over alpha. Whatever is behind it in OBS shows
  through.
- `chrome=0` — every button, the setup screen, the recorder panel and toasts are
  hidden, and the broadcast **starts by itself**, because there is nobody there
  to click. The pointer is hidden too.
- `overlay=1` — shorthand for both.
- `start=1` — start automatically but keep the controls (useful for share links
  and a second screen).

For a continuous (24/7) broadcast there is a separate guide:
**[docs/streaming-24jam.md](docs/streaming-24jam.md)** (in Indonesian) — free
platforms and their limits, the OBS settings used here, keeping the stream alive,
and a pre-flight checklist.

For text outside the canvas (Stream Deck, `text_gdiplus`, a widget), the server
serves one small JSON record:

```bash
curl "http://localhost:8000/api/now.json?lat=-2.9909&lon=104.7566&lang=en&name=Palembang"
```

```json
{
  "ok": true,
  "place": { "name": "Palembang", "lat": -2.9909, "lon": 104.7566 },
  "observed": "2026-12-11T21:00",
  "temperature": { "c": 27.4, "f": 81.3 },
  "condition": { "code": 2, "label": "Partly Cloudy", "label_other": "Berawan Sebagian", "icon": "nt_partlycloudy" },
  "wind": { "kmh": 8.0, "mph": 5.0, "compass": "SE" },
  "pressure": { "hpa": 1009.4, "inhg": 29.81 },
  "today": { "high": { "c": 31.0, "f": 87.8 }, "low": { "c": 24.0, "f": 75.2 } }
}
```

Celsius and Fahrenheit always travel together, labels come in both Indonesian and
English, and a reading the upstream did not send stays `null` rather than becoming
a zero. The labels and icons are **the same ones the broadcast prints**: they are
copied from `web/js/i18n.js` and `web/js/weather.js` by
`tools/gen_nowjson.py`, and `tests/test_nowjson.py` keeps the three in step.

---

## Data sources & demo mode

- **Forecast & geocoding:** [Open-Meteo](https://open-meteo.com/) — free, no API key.
- **Fallback search:** [Photon](https://photon.komoot.io/) (ZIP codes/addresses) and a built-in
  city list.
- **Reverse geocoding:** [BigDataCloud](https://www.bigdatacloud.com/).
- **Radar:** [RainViewer](https://www.rainviewer.com/) plus [CARTO](https://carto.com/) /
  [OpenStreetMap](https://www.openstreetmap.org/) maps.
- **US alerts:** [api.weather.gov](https://www.weather.gov/documentation/services-web-api)
  (official CAP, including SAME area codes).
- **Global alerts:** [GDACS](https://www.gdacs.org/) — a public keyless RSS feed for tropical
  cyclones, floods, wildfires, earthquakes, and volcanoes.
- **Voice narration:** **Microsoft Edge Read Aloud** neural voices (keyless; not an
  official API — see [NOTICE.md](NOTICE.md)), **[VT] James from EAS Tools**, and
  **Google Translate TTS** as the fallback.
- **International CAP:** [Filtered Alert Hub (alert-hub.org)](https://www.alert-hub.org/fah) — the
  `cap-alerts.s3.amazonaws.com/unfiltered/rss.xml` RSS feed that collects CAP from 150+ countries;
  each CAP document is read for geometry (polygon/circle) and severity.

How data is fetched:

1. The browser tries Open-Meteo **directly** (CORS is supported).
2. If that fails, the browser asks the local `/api/forecast` proxy (the server caches for five
   minutes).
3. If both fail, the emulator falls back to **demo mode** and shows the badge
   `MODE DEMO · DATA CONTOH`.

Official NWS weather alerts only cover the United States. For major hazards worldwide the app adds
a second source, GDACS, fetched from the public RSS feed and filtered to a 750 km radius around the
location. Both sources are merged and sorted by severity (Extreme → Severe → Moderate → Minor), so
the alert page still appears outside the US when a cyclone, major flood, or earthquake is nearby.

For countries outside the United States the app uses **CAP from the Filtered Alert Hub**: the
global feed is filtered by the location's country code, then each CAP document (BMKG, BoM,
MeteoAlarm, …) is read for its polygons/circles so only alerts that genuinely cover the location
are shown.

Every alert is presented like a real EAS product: a three-letter event code (e.g. `TOR`), severity,
sender, validity window, official instructions, and the SAME header
`ZCZC-WXR-EEE-PSSCCC+TTTT-JJJHHMM-LLLLLLLL-` assembled from the validity time and CAP area codes.
When no service has an active alert, the page is skipped.

Both states are hard to see on an ordinary day, so the settings screen has a **Broadcast preview**
section:

- **Demo mode · sample data** — the broadcast uses sample data without waiting on the network;
  the `MODE DEMO · DATA CONTOH` badge still shows.
- **Alert mode · one sample** — one sample alert is injected into the broadcast, marked `SAMPLE`
  in the headline, the EAS bar and its source (callsign `SAMPLE01`), so the alert page and the EAS
  bar can be inspected even when no real warning exists.

Both are stored with the other settings and apply when the broadcast starts.

---

## Repository layout

```text
.
├── server.py                  # entry point: python3 server.py
├── stream.py                  # live-stream entry point: python3 stream.py
├── intellistar/
│   ├── hls.py                 # ffmpeg command, HLS playlist, player server on :8090
│   ├── screencast.py          # browser frames via CDP Page.startScreencast
│   ├── upstream.py            # Open-Meteo + NWS client, TTL cache, validation
│   ├── tts.py                 # voice catalogue + Edge → EAS → Google fallback chain
│   ├── edgetts.py             # a small RFC 6455 WebSocket + the Edge neural protocol
│   ├── nowjson.py             # /api/now.json: one flat weather record
│   └── webapp.py              # HTTP server: static files + /api/*
├── web/
│   ├── index.html             # broadcast canvas + setup screen
│   ├── css/                   # the original IntelliStar styling plus scene/setup,
│   │                          #   the visual skins (xd.css, gen1.css) and lite.css
│   ├── assets/                # condition icons, logos, timeline graphics, backgrounds
│   ├── fonts/                 # Akko Pro (from the upstream project)
│   ├── images/gen1/           # real panels and LDL artwork from intellistar-1 (GPL-3.0)
│   ├── js/
│   │   ├── app.js             # broadcast engine & UI control
│   │   ├── weather.js         # pure logic: WMO → icon/text/narration/units
│   │   ├── demo.js            # deterministic sample weather generator
│   │   ├── flavors.js         # renderE flavor/segment port
│   │   ├── api.js             # Open-Meteo, geocoding, radar, alerts
│   │   ├── alerts.js          # SAME codes, ZCZC headers, severity ordering
│   │   ├── tts.js             # cloud TTS narration
│   │   ├── scene.js           # CSS weather background
│   │   ├── radar.js           # Leaflet + RainViewer map
│   │   ├── regional.js        # regional map page
│   │   ├── record.js          # screen capture + canvas compositing + MediaRecorder
│   │   ├── perf.js            # light mode / device detection
│   │   ├── music.js           # generative Web Audio music
│   │   ├── places.js          # offline city list
│   │   ├── i18n.js            # Indonesian/English dictionary + language packs
│   │   ├── lang-packs.js      # on-air text for Español, Português, 日本語
│   │   ├── eas.js             # EAS attention signal (two oscillators)
│   │   ├── snapshot.js        # frame → 1920×1080 PNG
│   │   ├── share.js           # setup ↔ URL (share links, OBS source)
│   │   ├── rotation.js        # two-to-three town rotation
│   │   ├── voices.js          # narration catalogue (generated)
│   │   ├── narration.js       # narration in the voice's own language
│   │   ├── pronounce.js       # place names respelled for non-Indonesian voices
│   │   ├── timing.js          # how long a page stays on screen for the narration
│   │   └── narration-packs-*.js # 29 language scripts (15 lines + 29 conditions)
│   ├── live.html              # live-stream player page
│   ├── sw.js                  # service worker (offline & updates)
│   ├── manifest.webmanifest   # PWA manifest
│   ├── icons/                 # icons, drawn by tools/gen_icons.py
│   ├── tests/                 # Node tests (weather logic, flavors, demo)
│   ├── vendor/hls/            # hls.js 1.7.5 light (Apache-2.0)
│   └── vendor/leaflet/        # Leaflet 1.9.4 (BSD-2-Clause)
├── tests/                     # Python tests (server & upstream)
├── docs/                      # architecture & source notes
├── .github/workflows/pages.yml # static deploy to GitHub Pages
├── Dockerfile
├── Dockerfile.stream          # app + ffmpeg + Chromium, for broadcasting
├── NOTICE.md
└── LICENSE
```

---

## Testing

```bash
npm test          # JavaScript + Python
npm run test:js   # node --test web/tests/*.test.mjs
npm run test:py   # python3 -m unittest discover -s tests -t . -v
```

What the tests cover:

- Mapping 28 WMO weather codes to day/night icons and Indonesian/English text.
- Unit conversions (Celsius/Fahrenheit, km/h/mph, hPa/inHg, km/miles).
- Building the view model from the Open-Meteo response, including narration and the night forecast.
- Picking the observation hour, the worst night condition, and the weekday labels.
- The demo generator: deterministic, same data shape as Open-Meteo, responsive to the season.
- renderE flavors: day/night segment order, alerts, compact, storm.
- Offline search and the fallback chain.
- Server: static files, MIME types, traversal, 404, `/api/health`, validation, and upstream
  failures → 502 with a demo marker.
- Upstream client: caching, coordinate validation, geocoding normalisation, US alerts.
- Narration: the voice catalogue, language mapping for fallbacks, Google text splitting, the
  `Sec-MS-GEC` token recipe, SSML, the WebSocket codec (frames, masking, ping), and one real
  handshake against a local socket server.
- Markup structure: the lower third, timeline, logo, badge, and hint must sit inside the scaled
  `#render-frame` canvas, and every stylesheet/script link must carry the build tag.

---

## Limitations

- Settings for **Español, Português, and 日本語**: the on-air text is fully translated, but settings that are not yet translated appear in English (never Indonesian).
- The broadcast font (Akko Pro) carries no CJK glyphs, so a Japanese broadcast uses the system CJK face (Hiragino / Yu Gothic / Meiryo / Noto Sans JP). On a system with no CJK font at all, Japanese appears as boxes.
- The **A Year Ago Today** page needs a network connection for the Open-Meteo archive; in demo mode its numbers are generated from sample data.
- This is a **fan emulator**, not a pixel-perfect recreation of IntelliStar 1. The flavor model and
  broadcast flow are inspired by renderE; the look uses the IntelliStar 2013 recreation from
  intellistar-emulator.
- Official weather alerts are US-only, and only appear when running through `server.py` (it needs
  the proxy).
- Radar needs internet; on failure the radar page shows a "radar unavailable" panel and the
  broadcast continues. Native radar tiles stop at zoom 7 (RainViewer's free API limit), so deeper
  zooms show upscaled tiles.
- Recording uses the browser's screen capture: current Chrome/Edge/Firefox support it, and audio
  only comes through when "Share tab audio" is ticked in the picker. Safari's MediaRecorder is
  limited to MP4. When a browser supports none of it, the record button is hidden.
- Chrome leaves **the tab you are on** out of the picker unless it is asked for; the app now asks
  (`selfBrowserSurface: "include"`, `preferCurrentTab`), so the IntelliStar tab is listed and
  pre-selected.
- A page inside an **iframe** may not use screen capture at all unless the embedder sets
  `allow="display-capture"`; without it the picker **never opens**. The record panel says so and
  offers a one-click **Open in a new tab** instead of a button that looks dead.
- The live stream needs **ffmpeg** and **Chromium/Chrome** on the machine running `stream.py`. Neither is a Python dependency, so the plain `Dockerfile` image does not include them (use `Dockerfile.stream`). The stream carries video only — narration audio is not broadcast.
- Voice narration uses three public keyless services. The main one, Microsoft Edge's neural
  voices, is an internal Microsoft service (not an official API) and can change at any time, so
  narration has a fallback chain: Edge → Google Translate in the same language, and the [VT] James
  voice → Google English. If all of them fail, a notice appears and the broadcast continues
  silently.
- The radar basemap uses Esri tiles (free for non-commercial use) because CARTO raster tiles have
  shown an "API KEY REQUIRED" watermark since 2026.
- Data quality depends on Open-Meteo (global forecast models, limited local resolution).

---

## Credits & license

The project's code is released under the [MIT License](LICENSE). Visual assets, fonts, and
trademarks have their own terms — read [NOTICE.md](NOTICE.md). In particular `web/images/gen1/` is
**GPL-3.0** (see `web/images/gen1/README.md`).

- **qconrad/intellistar-emulator** (MIT, commit `7468bdd`, 2024-11-23): CSS, condition icons, logo,
  timeline graphics, Akko Pro font, and the IntelliStar 2013 recreation layout.
- **MistWeatherMedia/intellistar-1** (**GPL-3.0**): the Visual Generasi 1 assets in
  `web/images/gen1/` — product panels, blue LDL template, tabs, and banner. Only the images are
  used; the CSS is written here.
- **LeWolfYT/renderE** (commit `edd18c7`): the inspiration for the `Local_*` product model,
  flavors/segments, alert-first ordering, and the LDL crawl. No renderE Python code was copied.
- **Leaflet** 1.9.4 (BSD-2-Clause), **Open-Meteo**, **RainViewer**, **Esri** (basemap),
  **OpenStreetMap**, **Photon**, **BigDataCloud**, **NWS**, **Google Translate TTS** (narration).
- The Weather Channel, Local on the 8s, and IntelliStar are trademarks of their respective owners.
  This project is not affiliated with TWC.
