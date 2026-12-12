/**
 * The recorder: container choice, crop maths, file naming, and one full take
 * driven against a fake MediaRecorder (no browser, no screen).
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BroadcastRecorder,
  RECORD_QUALITIES,
  captureBlockedHere,
  captureConstraints,
  describeCaptureFailure,
  displayCaptureAllowed,
  cropBox,
  formatBytes,
  formatDuration,
  limitSeconds,
  pickMimeType,
  qualityById,
  recordingFilename,
  recordingSupported,
  supportedFormats,
} from '../js/record.js';

const WEBM_ONLY = (type) => type.startsWith('video/webm') || type.startsWith('audio/webm');
const EVERYTHING = () => true;
const NOTHING = () => false;

test('the container is the best one this browser can actually record', () => {
  assert.equal(
    pickMimeType({ isSupported: WEBM_ONLY }),
    'video/webm;codecs=vp9,opus',
    'VP9 with Opus is preferred',
  );
  assert.equal(
    pickMimeType({ isSupported: (type) => type.startsWith('video/webm;codecs=vp8') }),
    'video/webm;codecs=vp8,opus',
    'it falls back to VP8',
  );
  assert.equal(
    pickMimeType({ format: 'mp4', isSupported: WEBM_ONLY }),
    null,
    'MP4 is not offered when the browser cannot write it',
  );
  assert.equal(
    pickMimeType({ format: 'mp4', isSupported: EVERYTHING }),
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  );
  assert.equal(
    pickMimeType({ mode: 'audio', isSupported: WEBM_ONLY }),
    'audio/webm;codecs=opus',
    'sound-only recordings use an audio container',
  );
  assert.equal(pickMimeType({ isSupported: NOTHING }), null);
  assert.equal(pickMimeType({ isSupported: undefined }), null, 'no support function means no format');
});

test('the format picker only offers what works', () => {
  assert.deepEqual(supportedFormats({ isSupported: WEBM_ONLY }), ['auto', 'webm']);
  assert.deepEqual(supportedFormats({ isSupported: EVERYTHING }), ['auto', 'webm', 'mp4']);
});

test('quality presets and time limits', () => {
  assert.equal(qualityById('720').width, 1280);
  assert.equal(qualityById('999').id, '1080', 'an unknown preset falls back to the first');
  assert.equal(RECORD_QUALITIES.at(-1).bitrate < RECORD_QUALITIES[0].bitrate, true);
  assert.equal(limitSeconds('3'), 180);
  assert.equal(limitSeconds('off'), 0);
  assert.equal(limitSeconds('nope'), 0);
});

test('the capture asks for the pixels the crop needs', () => {
  const constraints = captureConstraints('720', 24);
  assert.equal(constraints.video.frameRate.ideal, 24);
  assert.equal(constraints.video.displaySurface, 'browser');
  assert.ok(constraints.video.width.ideal >= 1280, 'never capture smaller than the preset');
  assert.equal(constraints.audio.echoCancellation, false, 'music must not be processed');
  assert.equal(constraints.audio.autoGainControl, false);
});

test('the picker is told to list this tab, not to hide it', () => {
  // Chrome excludes the current tab from the picker unless asked, so the one
  // surface a viewer wants to record was the one missing from the list.
  const constraints = captureConstraints('1080', 30);
  assert.equal(constraints.selfBrowserSurface, 'include');
  assert.equal(constraints.preferCurrentTab, true);
  assert.equal(constraints.surfaceSwitching, 'include');
  assert.equal(constraints.systemAudio, 'include', 'or "share tab audio" never appears');
});

/* ---------------- embedded pages may not capture at all ---------------- */

test('the permissions policy is asked before the picker', () => {
  const allowed = { document: { featurePolicy: { allowsFeature: () => true } } };
  const denied = { document: { featurePolicy: { allowsFeature: () => false } } };
  assert.equal(displayCaptureAllowed(allowed), true);
  assert.equal(displayCaptureAllowed(denied), false);
  // No policy object (Node, old browsers): let the API decide.
  assert.equal(displayCaptureAllowed({}), true);
  assert.equal(displayCaptureAllowed({ document: {} }), true);
});

test('a blocked embedder is recognised as such', () => {
  const frame = { self: {}, top: {}, document: { featurePolicy: { allowsFeature: () => false } } };
  assert.notEqual(frame.self, frame.top);
  assert.equal(captureBlockedHere(frame), true);
  // A top-level page is never "blocked by an embedder", whatever the policy says.
  const top = { self: frame.self, top: frame.self, document: frame.document };
  assert.equal(captureBlockedHere(top), false);
});

test('a refused capture says which kind of refusal it was', () => {
  const embedded = { self: {}, top: {} };
  const top = { self: {}, top: null };
  top.top = top.self;
  assert.equal(
    describeCaptureFailure({ name: 'NotAllowedError' }, embedded),
    'needs-own-tab',
    'no picker ever opened inside a blocked iframe',
  );
  assert.match(
    describeCaptureFailure({ name: 'NotAllowedError', message: 'Permission denied' }, top),
    /^cancelled/,
    'a dismissed picker is a cancel, not a broken browser',
  );
  assert.equal(describeCaptureFailure({ name: 'NotReadableError' }, top), 'no-source');
  assert.equal(describeCaptureFailure({ name: 'SecurityError' }, top), 'insecure');
  assert.equal(describeCaptureFailure({ name: 'NotSupportedError' }, top), 'unsupported');
});

test('a blocked page never even calls getDisplayMedia', async () => {
  let called = 0;
  const rec = new BroadcastRecorder({
    env: {
      MediaRecorder: function MediaRecorder() {},
      MediaStream: function MediaStream() {},
      self: {},
      top: {},
      document: { featurePolicy: { allowsFeature: () => false } },
      navigator: { mediaDevices: { getDisplayMedia: async () => { called += 1; } } },
      setInterval: globalThis.setInterval,
      clearInterval: globalThis.clearInterval,
    },
  });
  await assert.rejects(() => rec.start({ mode: 'video' }), /needs-own-tab/);
  assert.equal(called, 0);
});

test('the crop maps the broadcast frame onto the captured picture', () => {
  // A 1280 px wide window captured at 2560 px (a 2× screen).
  const box = cropBox({ left: 100, top: 40, width: 1080, height: 608 }, 2560, 1440, 1280);
  assert.deepEqual(box, { sx: 200, sy: 80, sw: 2160, sh: 1216 });

  // A frame that runs off the captured picture is clamped, never negative.
  const clamped = cropBox({ left: 1200, top: 0, width: 1080, height: 608 }, 1920, 1080, 1920);
  assert.equal(clamped.sx, 1200);
  assert.equal(clamped.sw, 720, 'the crop stops at the edge of the picture');
  assert.ok(clamped.sw >= 1 && clamped.sh >= 1);

  const offscreen = cropBox({ left: 5000, top: 0, width: 100, height: 100 }, 1920, 1080, 1920);
  assert.equal(offscreen.sx, 1919, 'a frame outside the picture still yields a one-pixel box');

  const missing = cropBox(null, 1920, 1080, 1920);
  assert.deepEqual(missing, { sx: 0, sy: 0, sw: 1920, sh: 1080 }, 'no frame means the whole picture');
});

test('file names are safe and tell you what is inside', () => {
  const date = new Date(2026, 11, 11, 13, 45, 7);
  assert.equal(
    recordingFilename({ place: 'Palembang', date, mime: 'video/webm' }),
    'IntelliStar-Palembang-20261211-134507.webm',
  );
  assert.equal(
    recordingFilename({ place: 'Kota Baru!', date, mime: 'video/mp4;codecs=avc1' }),
    'IntelliStar-Kota-Baru-20261211-134507.mp4',
  );
  assert.equal(
    recordingFilename({ place: '  ', date, mime: 'audio/webm' }),
    'IntelliStar-broadcast-20261211-134507.webm',
    'a nameless place still produces a usable file',
  );
  assert.ok(recordingFilename({ place: 'x'.repeat(100), date }).length < 90, 'the slug is capped');
});

test('the clock and the file size read like a video player', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(42_000), '0:42');
  assert.equal(formatDuration(125_000), '2:05');
  assert.equal(formatDuration(3_725_000), '1:02:05');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(12_400_000), '11.8 MB');
});

/* ------------------------------------------------------------------ *
 * One full take, driven by a fake MediaRecorder
 * ------------------------------------------------------------------ */

function makeFakeEnv({ withAudio = true, chunkSize = 1000, supported = WEBM_ONLY } = {}) {
  const stopped = [];

  class FakeTrack {
    constructor(kind) {
      this.kind = kind;
    }

    stop() {
      stopped.push(this.kind);
    }

    addEventListener() {}
  }

  class FakeStream {
    constructor(tracks = []) {
      this.tracks = [...tracks];
    }

    addTrack(track) {
      this.tracks.push(track);
    }

    getTracks() {
      return this.tracks;
    }

    getVideoTracks() {
      return this.tracks.filter((track) => track.kind === 'video');
    }

    getAudioTracks() {
      return this.tracks.filter((track) => track.kind === 'audio');
    }
  }

  const display = new FakeStream([
    new FakeTrack('video'),
    ...(withAudio ? [new FakeTrack('audio')] : []),
  ]);

  class FakeRecorder {
    static isTypeSupported = supported;

    constructor(stream, options) {
      this.stream = stream;
      this.mimeType = options.mimeType;
      this.state = 'inactive';
      FakeRecorder.last = this;
    }

    start() {
      this.state = 'recording';
      // A real MediaRecorder hands over Blobs; they are what carries `.size`.
      setTimeout(() => this.ondataavailable?.({ data: new Blob([new Uint8Array(chunkSize)]) }), 5);
    }

    stop() {
      this.state = 'inactive';
      setTimeout(() => this.onstop?.(), 5);
    }
  }

  const env = {
    MediaRecorder: FakeRecorder,
    MediaStream: FakeStream,
    Blob,
    Uint8Array,
    document: {
      createElement(tag) {
        if (tag === 'canvas') {
          return {
            width: 0,
            height: 0,
            getContext: () => ({ drawImage() {} }),
            captureStream: () => new FakeStream([new FakeTrack('video')]),
          };
        }
        return {
          play: () => Promise.resolve(),
          addEventListener() {},
          set srcObject(value) {
            this._src = value;
          },
          get srcObject() {
            return this._src;
          },
          videoWidth: 1920,
          videoHeight: 1080,
        };
      },
    },
    navigator: {
      mediaDevices: {
        getDisplayMedia: async () => display,
      },
    },
    innerWidth: 1280,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
  };

  return { env, display, stopped };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('a take records, stops, and hands back a file', async () => {
  const { env, display, stopped } = makeFakeEnv();
  const saved = [];
  const states = [];
  const recorder = new BroadcastRecorder({
    env,
    place: 'Palembang',
    now: () => new Date(2026, 11, 11, 13, 45, 7).getTime(),
    frameRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    onState: (snapshot) => states.push(snapshot.recording),
    onSaved: (payload) => saved.push(payload),
    onError: (code) => assert.fail(`unexpected error: ${code}`),
  });

  assert.equal(recorder.supported, true);
  await recorder.start({ quality: '720', fps: 24, audio: true, mode: 'video', format: 'auto' });
  assert.equal(recorder.recording, true);
  assert.equal(states.at(-1), true, 'the UI is told recording started');

  await wait(20);
  recorder.stop('manual');
  await wait(20);

  assert.equal(saved.length, 1);
  assert.equal(saved[0].mime, 'video/webm;codecs=vp9,opus');
  assert.match(saved[0].filename, /^IntelliStar-Palembang-\d{8}-\d{6}\.webm$/);
  assert.equal(saved[0].bytes, 1000);
  assert.equal(saved[0].blob.type, 'video/webm;codecs=vp9,opus');
  assert.equal(recorder.recording, false);
  // The display stream and the composite both get torn down; the audio track
  // is in both, so it is stopped twice, which is harmless.
  assert.deepEqual([...new Set(stopped)].sort(), ['audio', 'video'], 'every capture track is released');
  assert.equal(display.getTracks().length, 2);
});

test('sound-only needs the tab audio the viewer did not share', async () => {
  const { env } = makeFakeEnv({ withAudio: false });
  const recorder = new BroadcastRecorder({ env });
  await assert.rejects(
    () => recorder.start({ mode: 'audio', audio: true }),
    /no-audio/,
    'a silent capture is reported instead of producing an empty file',
  );
  assert.equal(recorder.recording, false);
});

test('an unsupported browser says so instead of offering a dead button', async () => {
  const recorder = new BroadcastRecorder({ env: {} });
  assert.equal(recorder.supported, false);
  await assert.rejects(() => recorder.start({}), /unsupported/);

  assert.equal(recordingSupported({}), false, 'no MediaRecorder, no recording');
  assert.equal(recordingSupported({ MediaRecorder: function () {} }), false, 'no capture API either');
  assert.equal(
    recordingSupported({
      MediaRecorder: function () {},
      navigator: { mediaDevices: { getDisplayMedia: () => {} } },
    }),
    true,
  );
});

test('a capture the viewer cancelled is reported, not saved', async () => {
  const { env } = makeFakeEnv();
  env.navigator.mediaDevices.getDisplayMedia = async () => {
    throw new Error('Permission denied');
  };
  const errors = [];
  const recorder = new BroadcastRecorder({ env, onError: (code) => errors.push(code) });
  await assert.rejects(() => recorder.start({}), /cancelled: Permission denied/);
  assert.deepEqual(errors, []);
});

test('a take with no data reports empty instead of downloading nothing', async () => {
  const { env } = makeFakeEnv({ chunkSize: 0 });
  const errors = [];
  const recorder = new BroadcastRecorder({ env, onError: (code) => errors.push(code) });
  await recorder.start({});
  await wait(15);
  recorder.stop('manual');
  await wait(20);
  assert.deepEqual(errors, ['empty']);
});

test('the time limit stops a take on its own', async () => {
  const { env } = makeFakeEnv();
  const saved = [];
  const recorder = new BroadcastRecorder({ env, onSaved: (payload) => saved.push(payload) });
  await recorder.start({ limit: '1' });
  assert.equal(recorder.recording, true);
  recorder.stop('limit');
  await wait(20);
  assert.equal(saved.length, 1);
});
