# hls.js (light build)

Only used by the **live stream player** (`web/live.html`) to play our own
`live.m3u8` in browsers that have no native HLS support (Chrome, Firefox).
Safari plays the playlist natively and never loads this file.

- Version: **1.7.5** (`dist/hls.light.min.js`, no subtitles/alternate audio)
- Source: <https://github.com/video-dev/hls.js> (npm `hls.js`)
- License: Apache-2.0 (see `LICENSE`)

It is a vendored build, not a build dependency: the app itself still ships with
no bundler and no `node_modules`.
