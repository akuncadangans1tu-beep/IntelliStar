/**
 * record.js — record the broadcast to a file.
 *
 * The show is DOM and CSS, not a single <canvas>, so there is nothing to read
 * pixel by pixel without dragging in a whole rendering library. Every current
 * browser does have screen capture: `getDisplayMedia` returns a MediaStream of
 * the chosen tab (with its audio, if the viewer ticks "share tab audio").
 *
 * That stream covers the *whole tab*, browser padding and the app's own HUD
 * included. So the frames are re-composited: the captured picture is cropped to
 * the 1920×1080 broadcast frame and drawn onto an offscreen canvas, which is
 * then what gets recorded. The result is a clean picture at exactly the chosen
 * size — no HUD, no window size, no letterboxing.
 */

/** Recording presets. The bitrate is what a 1080p broadcast actually needs. */
export const RECORD_QUALITIES = [
  { id: '1080', width: 1920, height: 1080, bitrate: 8_000_000, label: '1080p' },
  { id: '720', width: 1280, height: 720, bitrate: 4_500_000, label: '720p' },
  { id: '480', width: 854, height: 480, bitrate: 2_000_000, label: '480p' },
];

export const RECORD_FPS_OPTIONS = [24, 30, 60];

/** "no limit" plus a few sane caps. */
export const RECORD_LIMITS = [
  { id: 'off', seconds: 0 },
  { id: '1', seconds: 60 },
  { id: '3', seconds: 180 },
  { id: '5', seconds: 300 },
  { id: '10', seconds: 600 },
];

export const RECORD_FORMATS = ['auto', 'webm', 'mp4'];
export const RECORD_MODES = ['video', 'audio'];

const VIDEO_MIMES = {
  webm: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
  mp4: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=h264,aac', 'video/mp4'],
};

const AUDIO_MIMES = {
  webm: ['audio/webm;codecs=opus', 'audio/webm'],
  mp4: ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'],
};

/** WebM first: it is the container every MediaRecorder implements. */
const FORMAT_ORDER = { auto: ['webm', 'mp4'], webm: ['webm'], mp4: ['mp4'] };

export function qualityById(id) {
  return RECORD_QUALITIES.find((quality) => quality.id === String(id)) || RECORD_QUALITIES[0];
}

export function limitSeconds(id) {
  const found = RECORD_LIMITS.find((limit) => limit.id === String(id));
  return found ? found.seconds : 0;
}

export function formatExtension(mime) {
  const value = String(mime || '');
  if (value.includes('mp4')) return 'mp4';
  if (value.includes('ogg')) return 'ogg';
  return 'webm';
}

/**
 * The best container this browser can actually record.
 * @returns {string|null} null when it supports none of them
 */
export function pickMimeType({ mode = 'video', format = 'auto', isSupported } = {}) {
  const supports = typeof isSupported === 'function' ? isSupported : () => false;
  const table = mode === 'audio' ? AUDIO_MIMES : VIDEO_MIMES;
  for (const container of FORMAT_ORDER[format] || FORMAT_ORDER.auto) {
    for (const candidate of table[container] || []) {
      try {
        if (supports(candidate)) return candidate;
      } catch {
        /* a picker that throws supports nothing */
      }
    }
  }
  return null;
}

/** Which formats can be offered in the picker right now. */
export function supportedFormats({ mode = 'video', isSupported } = {}) {
  return RECORD_FORMATS.filter(
    (format) => format === 'auto' || pickMimeType({ mode, format, isSupported }) !== null,
  );
}

/**
 * What to ask the tab picker for. Asking for the ideal size keeps the capture
 * sharp on a small window; the canvas does the resizing anyway.
 */
export function captureConstraints(qualityId, fps = 30) {
  const quality = qualityById(qualityId);
  const rate = Number(fps) > 0 ? Number(fps) : 30;
  return {
    video: {
      frameRate: { ideal: rate, max: rate },
      width: { ideal: Math.max(quality.width, 1920) },
      height: { ideal: Math.max(quality.height, 1080) },
      displaySurface: 'browser',
    },
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 2,
    },
    // Chrome leaves *this* tab out of the picker by default
    // (`selfBrowserSurface` defaults to "exclude"), so the one surface a viewer
    // most wants to record — the broadcast they are watching — was the one
    // missing from the list. Ask for it by name, and pre-select it. Other
    // browsers ignore the unknown keys.
    selfBrowserSurface: 'include',
    preferCurrentTab: true,
    surfaceSwitching: 'include',
    // "Share tab audio" only appears when the browser is allowed to offer it.
    systemAudio: 'include',
  };
}

/**
 * Map the broadcast frame (CSS pixels) onto the captured picture (device
 * pixels), so the crop is right on a Retina screen and on a zoomed page too.
 */
export function cropBox(frameRect, videoWidth, videoHeight, viewportWidth) {
  const width = Math.max(0, Number(videoWidth) || 0);
  const height = Math.max(0, Number(videoHeight) || 0);
  const view = Math.max(1, Number(viewportWidth) || width || 1);
  const scale = width / view;
  const rect = frameRect || {};
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const sx = clamp(Math.round((Number(rect.left) || 0) * scale), 0, Math.max(0, width - 1));
  const sy = clamp(Math.round((Number(rect.top) || 0) * scale), 0, Math.max(0, height - 1));
  const sw = clamp(Math.round((Number(rect.width) || view) * scale), 1, width - sx);
  const sh = clamp(Math.round((Number(rect.height) || height) * scale), 1, height - sy);
  return { sx, sy, sw, sh };
}

/** `Palembang` + 11 Dec 2026 13:45:07 → `IntelliStar-Palembang-20261211-134507.webm` */
export function recordingFilename({ place = '', date = new Date(), mime = 'video/webm' } = {}) {
  const slug =
    String(place || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'broadcast';
  const pad = (value) => String(value).padStart(2, '0');
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `IntelliStar-${slug}-${stamp}.${formatExtension(mime)}`;
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

export function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Will the browser let this document use screen capture at all?
 *
 * A page inside an iframe is only allowed to call `getDisplayMedia` when the
 * embedder says `allow="display-capture"`. Without it the call fails *instantly*
 * with `NotAllowedError` and **no picker ever appears**, which reads as "the
 * button does nothing" — exactly the report that started this. The permissions
 * policy can be asked beforehand, so the UI can explain instead of failing.
 */
export function displayCaptureAllowed(env = globalThis) {
  const doc = env && env.document;
  const policy = doc && (doc.permissionsPolicy || doc.featurePolicy);
  if (!policy || typeof policy.allowsFeature !== 'function') return true;
  try {
    return policy.allowsFeature('display-capture') !== false;
  } catch {
    return true;
  }
}

/** Is this page embedded somewhere that forbids screen capture? */
export function captureBlockedHere(env = globalThis) {
  const embedded = Boolean(env && env.self && env.top && env.self !== env.top);
  return embedded && !displayCaptureAllowed(env);
}

/** Does this browser have the pieces the recorder is built from? */
export function recordingSupported(env = globalThis) {
  return Boolean(
    env &&
      env.MediaRecorder &&
      env.navigator &&
      env.navigator.mediaDevices &&
      typeof env.navigator.mediaDevices.getDisplayMedia === 'function',
  );
}

export function downloadBlob(blob, filename, env = globalThis) {
  const url = env.URL.createObjectURL(blob);
  const anchor = env.document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  env.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoking immediately breaks Safari, which reads the blob asynchronously.
  setTimeout(() => {
    try {
      env.URL.revokeObjectURL(url);
    } catch {
      /* already gone */
    }
  }, 10_000);
  return url;
}

/**
 * Turn the browser's refusal into a code the UI can explain.
 *
 * `NotAllowedError` is used both for "the viewer dismissed the picker" and for
 * "this document may not ask" — the difference is the iframe, not the message.
 */
export function describeCaptureFailure(error, env = globalThis) {
  const name = String((error && error.name) || '');
  const message = String((error && error.message) || 'capture refused');
  if (name === 'NotAllowedError') {
    const embedded = Boolean(env && env.self && env.top && env.self !== env.top);
    return embedded ? 'needs-own-tab' : 'cancelled: picker dismissed';
  }
  if (name === 'NotReadableError' || name === 'AbortError') return 'no-source';
  if (name === 'SecurityError') return 'insecure';
  if (name === 'NotSupportedError') return 'unsupported';
  return `cancelled: ${message}`;
}

/**
 * One capture session: open the picker, record, hand back a file.
 *
 * Nothing here touches the app's DOM beyond creating the hidden video/canvas
 * the compositor needs, and everything is injected through `env`, so the whole
 * flow is driven by a fake in the tests.
 */
export class BroadcastRecorder {
  constructor({
    onState = () => {},
    onTick = () => {},
    onSaved = () => {},
    onError = () => {},
    env = globalThis,
    now = () => Date.now(),
    place = '',
    frameRect = null,
  } = {}) {
    this.env = env;
    this.now = now;
    this.place = place;
    this.frameRect = frameRect;
    this.onState = onState;
    this.onTick = onTick;
    this.onSaved = onSaved;
    this.onError = onError;
    this.recorder = null;
    this.display = null;
    this.composite = null;
    this.video = null;
    this.canvas = null;
    this.drawTimer = null;
    this.chunks = [];
    this.options = null;
    this.startedAt = 0;
    this.bytes = 0;
    this.timer = null;
    this.stopReason = null;
  }

  get supported() {
    return recordingSupported(this.env);
  }

  get recording() {
    return Boolean(this.recorder && this.recorder.state === 'recording');
  }

  get elapsedMs() {
    return this.recorder ? this.now() - this.startedAt : 0;
  }

  setPlace(place) {
    this.place = String(place || '');
  }

  /**
   * Begin a session. Rejects with a readable code (`unsupported`, `no-format`,
   * `no-audio`, `cancelled: …`) so the UI can say something useful.
   */
  async start(options = {}) {
    if (this.recording) return this.snapshot();
    if (!this.supported) throw new Error('unsupported');
    // Cheapest refusal first: an embedded page that may not capture should not
    // even resolve a container.
    if (!displayCaptureAllowed(this.env)) throw new Error('needs-own-tab');

    const mode = RECORD_MODES.includes(options.mode) ? options.mode : 'video';
    const quality = qualityById(options.quality);
    const fps = Number(options.fps) > 0 ? Number(options.fps) : 30;
    const wantAudio = options.audio !== false;
    const mime = pickMimeType({
      mode,
      format: RECORD_FORMATS.includes(options.format) ? options.format : 'auto',
      isSupported: (type) => this.env.MediaRecorder.isTypeSupported(type),
    });
    if (!mime) throw new Error('no-format');

    let display;
    try {
      display = await this.env.navigator.mediaDevices.getDisplayMedia(
        captureConstraints(quality.id, fps),
      );
    } catch (error) {
      throw new Error(describeCaptureFailure(error, this.env));
    }

    const audioTracks = wantAudio && display.getAudioTracks ? display.getAudioTracks() : [];
    if (mode === 'audio') {
      if (!audioTracks.length) {
        this.stopTracks(display);
        throw new Error('no-audio');
      }
      this.display = display;
      this.composite = new this.env.MediaStream(audioTracks);
    } else {
      this.display = display;
      this.composite = this.compose(display, quality, fps, audioTracks);
    }

    const recorder = new this.env.MediaRecorder(this.composite, {
      mimeType: mime,
      videoBitsPerSecond: quality.bitrate,
      audioBitsPerSecond: 128_000,
    });

    this.recorder = recorder;
    this.chunks = [];
    this.bytes = 0;
    this.stopReason = null;
    this.options = { mode, quality: quality.id, fps, audio: wantAudio && audioTracks.length > 0, format: options.format, mime };
    this.startedAt = this.now();

    recorder.ondataavailable = (event) => {
      if (event && event.data && event.data.size) {
        this.chunks.push(event.data);
        this.bytes += event.data.size;
      }
    };
    recorder.onstop = () => this.finish();
    recorder.onerror = (event) => {
      const reason = (event && event.error && event.error.message) || 'recorder failed';
      this.abort(reason);
    };

    // "Stop sharing" in the browser bar ends the capture, not the recorder.
    const videoTrack = display.getVideoTracks ? display.getVideoTracks()[0] : null;
    if (videoTrack && videoTrack.addEventListener) {
      videoTrack.addEventListener('ended', () => {
        if (this.recorder) this.stop('track-ended');
      });
    }

    recorder.start(1000);
    this.timer = this.env.setInterval(() => {
      this.onTick(this.snapshot());
      const limit = limitSeconds(options.limit);
      if (limit && this.elapsedMs >= limit * 1000) this.stop('limit');
    }, 500);

    this.onState(this.snapshot());
    return this.snapshot();
  }

  /**
   * Put the captured tab on a canvas cropped to the broadcast frame, so the
   * file is exactly the show and nothing around it.
   */
  compose(display, quality, fps, audioTracks) {
    const document = this.env.document;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = display;
    const playing = video.play?.();
    if (playing && typeof playing.catch === 'function') playing.catch(() => {});

    const canvas = document.createElement('canvas');
    canvas.width = quality.width;
    canvas.height = quality.height;
    const context = canvas.getContext('2d', { alpha: false });

    const draw = () => {
      if (!video.videoWidth || !video.videoHeight) return;
      try {
        const rect = this.frameRect ? this.frameRect() : null;
        const viewport = this.env.innerWidth || video.videoWidth;
        const box = cropBox(rect, video.videoWidth, video.videoHeight, viewport);
        context.drawImage(video, box.sx, box.sy, box.sw, box.sh, 0, 0, quality.width, quality.height);
      } catch {
        /* a frame that is not ready yet is simply skipped */
      }
    };

    this.video = video;
    this.canvas = canvas;
    this.drawTimer = this.env.setInterval(draw, Math.max(16, Math.round(1000 / fps)));
    draw();

    // Every current browser has this on HTMLCanvasElement; a very old one does
    // not, and saying so beats a cryptic TypeError from the depths of the
    // compositor.
    if (typeof canvas.captureStream !== 'function') {
      this.teardown();
      throw new Error('no-composite');
    }
    const composite = canvas.captureStream(fps);
    audioTracks.forEach((track) => composite.addTrack(track));
    return composite;
  }

  snapshot() {
    return {
      recording: this.recording,
      elapsedMs: this.elapsedMs,
      bytes: this.bytes,
      ...(this.options || {}),
    };
  }

  stop(reason = 'manual') {
    if (!this.recorder) return;
    this.stopReason = reason;
    try {
      if (this.recorder.state !== 'inactive') this.recorder.stop();
      else this.finish();
    } catch {
      this.finish();
    }
  }

  /** Throw the take away (an error, a cancelled capture). */
  abort(reason) {
    this.stopReason = 'error';
    this.teardown();
    this.recorder = null;
    this.chunks = [];
    this.onState(this.snapshot());
    this.onError(reason);
  }

  finish() {
    const durationMs = this.now() - this.startedAt;
    const options = this.options || {};
    const chunks = this.chunks.slice();
    const failed = this.stopReason === 'error';
    this.recorder = null;
    this.chunks = [];
    this.teardown();

    if (failed) {
      this.onState(this.snapshot());
      return;
    }
    const blob = new this.env.Blob(chunks, { type: options.mime || 'video/webm' });
    const filename = recordingFilename({
      place: this.place,
      date: new Date(this.now()),
      mime: options.mime,
    });
    this.onState(this.snapshot());
    if (!chunks.length || !blob.size) {
      this.onError('empty');
      return;
    }
    this.onSaved({ blob, filename, mime: options.mime, durationMs, bytes: blob.size });
  }

  teardown() {
    if (this.timer) this.env.clearInterval(this.timer);
    if (this.drawTimer) this.env.clearInterval(this.drawTimer);
    this.timer = null;
    this.drawTimer = null;
    if (this.video) {
      try {
        this.video.srcObject = null;
      } catch {
        /* already detached */
      }
      this.video = null;
    }
    this.canvas = null;
    this.stopTracks(this.composite);
    this.stopTracks(this.display);
    this.composite = null;
    this.display = null;
  }

  stopTracks(stream) {
    if (!stream || !stream.getTracks) return;
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        /* already stopped */
      }
    });
  }
}
