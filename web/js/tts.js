/**
 * tts.js — spoken narration for the broadcast.
 *
 * This deliberately does **not** use `speechSynthesis`: the device voice
 * depends on whatever the OS has installed (often missing Indonesian, and
 * robotic on low-end hardware). Instead the narration is synthesised by a
 * cloud endpoint and played through an <audio> element, so every device with
 * an internet connection hears the same voice.
 *
 * Voices come in two shapes:
 *
 * - **Cloud voices** (`cloud: true`) are rendered by the local server through
 *   `POST /api/tts`: Microsoft Edge neural voices (the realistic, keyless,
 *   many-language provider — Indonesian, Javanese, and Sundanese included) and
 *   the EAS Tools [VT] voices. One request covers a whole page, and the server
 *   caches what it renders.
 * - **Google voices** are played straight from `translate_tts`. That endpoint
 *   only renders ~200 characters per request, so the text is split into small
 *   chunks. It is also what a static host (no server) can still play, and the
 *   automatic fallback when a cloud voice is unreachable.
 *
 * The voice list itself comes from `GET /api/tts/voices`, so adding a language
 * never means touching the front end. Without that endpoint (GitHub Pages) the
 * built-in list below is used.
 */

import { t } from './i18n.js';
import { formatAlertTime, gdacsEventName } from './alerts.js';
import { STATIC_VOICES } from './voices.js';
import { spokenPlace } from './pronounce.js';

/** How much of a CAP document is spoken, in characters. */
export const ALERT_SPEECH_CHARS = 600;

/**
 * The minimum catalogue, used only when `voices.js` somehow arrives empty. The
 * ids are the old provider-level ones, which is also what settings written by
 * earlier builds contain.
 */
export const TTS_VOICES = [
  { id: 'off', label: 'tts.off', tl: null, lang: null },
  { id: 'id', label: 'tts.id', tl: 'id', fallbackTl: 'id', lang: 'id' },
  { id: 'en-US', label: 'tts.enUS', tl: 'en-US', fallbackTl: 'en', lang: 'en', eas: true },
  { id: 'en-GB', label: 'tts.enGB', tl: 'en-GB', fallbackTl: 'en-GB', lang: 'en' },
];

export const OFF_VOICE = TTS_VOICES[0];

/**
 * How long the player waits before asking a voice service that just failed for
 * audio again. Without it every page of the show fired its own request, so an
 * offline device or a blocked endpoint produced a failure — and an error notice
 * — on all twelve pages of the loop instead of once.
 */
export const VOICE_RETRY_MS = 120000;

export function voiceById(id) {
  return catalog.find((voice) => voice.id === id) || OFF_VOICE;
}

/**
 * The text a voice shows in the setup screen.
 *
 * Built-in entries carry a dictionary key (`tts.enUS`) rather than a name, so
 * the key has to be translated here — printing it raw is how the dropdown once
 * read "tts.enUS". Server entries arrive with a finished label.
 */
export function voiceLabel(voice, lang = 'id') {
  const id = String(voice?.id || '');
  const raw = String(voice?.label || '');
  if (!raw) return id;
  if (!raw.startsWith('tts.')) return raw;
  const text = t(lang, raw);
  return text === raw ? id : text;
}

/**
 * The selectable voices: the bundled catalogue until `GET /api/tts/voices`
 * answers, then whatever the server offers (the server wins, because it knows
 * which neural voices actually exist today).
 */
function bundledCatalogue() {
  return STATIC_VOICES.length ? [OFF_VOICE, ...STATIC_VOICES.map(fromServerVoice)] : TTS_VOICES.slice();
}

let catalog = bundledCatalogue();

/** Back to the bundled list — the app never needs this, tests do. */
export function resetVoices() {
  catalog = bundledCatalogue();
  return catalog;
}

/** Every selectable voice, in catalogue order. */
export function ttsVoiceList() {
  return catalog.slice();
}

/**
 * Turn one entry of `/api/tts/voices` into the shape the player expects.
 * Pure function, so the mapping is unit-tested.
 */
export function fromServerVoice(entry) {
  const provider = String(entry?.provider || 'edge');
  const locale = String(entry?.locale || entry?.language || 'en');
  const base = locale.split('-')[0].toLowerCase();
  const cloud = provider === 'edge' || provider === 'eas';
  return {
    id: String(entry?.id || ''),
    label: String(entry?.label || entry?.id || ''),
    provider,
    group: String(entry?.group || 'other'),
    locale,
    lang: String(entry?.language || base),
    cloud,
    eas: provider === 'eas',
    tl: cloud ? null : locale,
    fallbackTl: base,
  };
}

/** Replace the catalogue (off first, then the server's list, no duplicates). */
export function setVoices(list) {
  const seen = new Set();
  const voices = (Array.isArray(list) ? list : [])
    .filter((voice) => voice && voice.id && voice.id !== 'off')
    .filter((voice) => (seen.has(voice.id) ? false : seen.add(voice.id)));
  if (!voices.length) return catalog;
  catalog = [OFF_VOICE, ...voices];
  return catalog;
}

/**
 * Ask the server which voices exist. A static host has no `/api/tts/voices`,
 * so a failure simply keeps the bundled catalogue.
 */
export async function loadVoices(fetcher = typeof fetch === 'function' ? fetch : null) {
  if (!fetcher) return catalog;
  try {
    const url = new URL('api/tts/voices', typeof location !== 'undefined' ? location.href : 'http://localhost/');
    const response = await fetcher(url.toString(), { headers: { Accept: 'application/json' } });
    if (!response.ok) return catalog;
    const payload = await response.json();
    const voices = Array.isArray(payload?.voices) ? payload.voices.map(fromServerVoice) : [];
    if (voices.length) setVoices(voices);
  } catch {
    /* offline or static: keep what we have */
  }
  return catalog;
}

/* ------------------------------------------------------------------ *
 * EAS Tools TTS — [VT] James (English US)
 * ------------------------------------------------------------------ */

/** Long-text cloud endpoints take a whole page in one request. */
export const CLOUD_CHUNK_LIMIT = 560;

/** Chunk size for a voice: cloud voices take pages, Google takes sentences. */
export function chunkLimitFor(voice) {
  return voice && (voice.cloud || voice.eas) ? CLOUD_CHUNK_LIMIT : 170;
}

export const EAS_TTS = Object.freeze({
  voice: 'james',
  voiceLabel: '[VT] James',
  endpoint: 'https://wagspuzzle.space/tools/eas-tts/index.php?handler=toolkit',
  assetBase: 'https://wagspuzzle.space/tools/eas-tts/',
  /** Same-origin proxy from server.py; on a static host it simply 404s. */
  proxyPath: 'api/tts',
  /** The service takes long text; one request per page saves the daily quota. */
  chunkLimit: 560,
  timeoutMs: 85000,
});

/**
 * VoiceText treats angle brackets and ampersands as markup, so plain narration
 * is stripped of them before it is posted. Pure function, unit tested.
 */
export function easText(text) {
  return String(text ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Form body for the EAS Tools TTS endpoint (`useOverrideTZ` is required). */
export function easFormBody(text, voice = EAS_TTS.voice) {
  return new URLSearchParams({
    text: easText(text),
    voice,
    useOverrideTZ: 'UTC',
  }).toString();
}

/**
 * The service sometimes answers with an HTML wrapper instead of the audio
 * itself; the download link is the only way to the file then.
 */
export function extractEasDownloadLink(html) {
  const match = String(html ?? '').match(/id=["']downloadlink["'][^>]*>\s*<a[^>]+href=["']([^"']+)["']/i);
  return match ? match[1] : null;
}

/** Error text the service embeds in its HTML answer, if any. */
export function extractEasError(html) {
  const source = String(html ?? '');
  const match = source.match(/<span id=["']jsonErrorMsg["']>([\s\S]*?)<\/span>/i);
  if (!match) return null;
  const cleaned = match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || null;
}

/** Rendered chunks are cached for the session: the service caps requests. */
const easCache = new Map();
const EAS_CACHE_LIMIT = 24;
/** 'unknown' until the first proxy attempt, then 'on' or 'off'. */
let easProxyState = 'unknown';

function pruneEasCache() {
  while (easCache.size > EAS_CACHE_LIMIT) {
    const [oldestKey, oldestUrl] = easCache.entries().next().value;
    easCache.delete(oldestKey);
    if (typeof oldestUrl === 'string' && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      try {
        URL.revokeObjectURL(oldestUrl);
      } catch {
        /* already gone */
      }
    }
  }
}

/** Forget the probe result, e.g. after the network came back. */
export function resetEasProxyProbe() {
  easProxyState = 'unknown';
}

export function ttsProxyUrl() {
  if (typeof location === 'undefined' || !location.href) return EAS_TTS.proxyPath;
  try {
    return new URL(EAS_TTS.proxyPath, location.href).toString();
  } catch {
    return EAS_TTS.proxyPath;
  }
}

function audioBlobFrom(blob) {
  if (!blob || !blob.size) throw new Error('empty audio');
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('blob urls unavailable');
  }
  return URL.createObjectURL(blob);
}

async function cloudViaProxy(text, voice) {
  const spoken = voice && voice.eas ? easText(text) : String(text ?? '');
  const response = await fetch(ttsProxyUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'audio/*, application/json' },
    body: JSON.stringify({ text: spoken, voice: (voice && voice.id) || EAS_TTS.voice }),
  });
  const type = response.headers?.get?.('Content-Type') || '';
  if (!response.ok || !type.includes('audio')) {
    throw new Error(`tts proxy ${response.status}`);
  }
  return audioBlobFrom(await response.blob());
}

async function easDirect(text) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), EAS_TTS.timeoutMs) : null;
  try {
    const response = await fetch(EAS_TTS.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: '*/*' },
      body: easFormBody(text),
      signal: controller?.signal,
    });
    if (!response.ok) throw new Error(`eas tts ${response.status}`);
    const type = response.headers?.get?.('Content-Type') || '';
    if (type.includes('audio')) return audioBlobFrom(await response.blob());

    const html = await response.text();
    const error = extractEasError(html);
    if (error) throw new Error(error);
    const link = extractEasDownloadLink(html);
    if (!link) throw new Error('no audio in the tts answer');
    const audio = await fetch(`${EAS_TTS.assetBase}${link.replace(/^\.?\//, '')}`);
    if (!audio.ok) throw new Error(`eas audio ${audio.status}`);
    return audioBlobFrom(await audio.blob());
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Playable object URL for one chunk of cloud narration (Edge neural or EAS).
 * @returns {Promise<string>}
 */
export function cloudAudioUrl(text, voice = voiceById('en-US')) {
  const spoken = voice && voice.eas ? easText(text) : String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!spoken) return Promise.reject(new Error('empty text'));
  const key = `${(voice && voice.id) || 'james'}|${spoken}`;
  const cached = easCache.get(key);
  if (cached) return cached;

  const pending = (async () => {
    const attempts = [];
    // The proxy is tried first when this server provides one: it keeps the
    // audio (and the daily quota) out of the browser and survives a missing
    // CORS header. On a static host the 404 switches it off for the session.
    if (easProxyState !== 'off') attempts.push(() => cloudViaProxy(spoken, voice));
    // Only the EAS service can be called straight from the browser; a neural
    // voice needs this server, so on a static host it falls through to the
    // Google voice in the same language.
    if (!voice || voice.eas) attempts.push(() => easDirect(spoken));

    let lastError = null;
    for (let index = 0; index < attempts.length; index += 1) {
      try {
        const url = await attempts[index]();
        if (index === 0 && attempts.length > 1) easProxyState = 'on';
        return url;
      } catch (error) {
        lastError = error;
        // The first attempt is the local proxy; a failure means this host has
        // no /api/tts, so stop asking for the rest of the session.
        if (index === 0 && attempts.length > 1) easProxyState = 'off';
      }
    }
    throw lastError || new Error('eas tts failed');
  })();

  easCache.set(key, pending);
  pending.then((url) => {
    easCache.set(key, url);
    pruneEasCache();
  }).catch(() => {
    easCache.delete(key);
  });
  return pending;
}

/** Kept for callers that only know the EAS voice. */
export function easAudioUrl(text) {
  // The id, not the locale: 'en-US' is the Google voice now.
  return cloudAudioUrl(text, voiceById('james'));
}

/**
 * Split a narration into chunks the endpoint will render.
 * Pure function so the splitting rules can be unit-tested.
 */
export function chunkText(text, limit = 170) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const sentences = clean.match(/[^.!?…]+[.!?…]*\s*/g) || [clean];
  const chunks = [];
  let current = '';

  const flush = () => {
    const value = current.trim();
    if (value) chunks.push(value);
    current = '';
  };

  for (const sentence of sentences) {
    if (`${current} ${sentence}`.trim().length <= limit) {
      current = `${current} ${sentence}`.trim();
      continue;
    }
    flush();
    if (sentence.trim().length <= limit) {
      current = sentence.trim();
      continue;
    }
    // A single very long sentence: break on clauses, then on words.
    for (const clause of sentence.match(/[^,;:]+[,;:]?\s*/g) || [sentence]) {
      if (`${current} ${clause}`.trim().length <= limit) {
        current = `${current} ${clause}`.trim();
        continue;
      }
      flush();
      if (clause.length <= limit) {
        current = clause.trim();
        continue;
      }
      for (const word of clause.split(/\s+/)) {
        if (`${current} ${word}`.trim().length <= limit) {
          current = `${current} ${word}`.trim();
        } else {
          flush();
          current = word;
        }
      }
    }
  }
  flush();
  return chunks;
}

/** Build the spoken script for a segment page. */
export function narrationFor(page, vm, lang, extra = {}) {
  const p = String(page || '');
  // The screen keeps the real spelling; the voice gets one it can pronounce
  // ("Palembang" is read as "Pelimbang" by an English voice — see pronounce.js).
  const place = spokenPlace(vm?.place, lang);

  if (p === 'current-page') {
    const current = vm?.current || {};
    return t(lang, 'tts.current', {
      condition: current.text || '',
      temp: current.temp ?? '',
      feels: current.feels ?? '',
      humidity: current.humidity ?? '',
      wind: current.windText || '',
    });
  }
  if (p === 'today-page') return vm?.today?.narrative || '';
  if (p === 'tonight-page') return vm?.tonight?.narrative || '';
  if (p === 'tomorrow-page') return vm?.tomorrow?.narrative || '';
  if (p === 'tomorrow-night-page') return vm?.tomorrowNight?.narrative || '';
  if (p === '7day-page') return t(lang, 'tts.outlook', { place });
  if (p === 'almanac-page') {
    const almanac = extra.almanac || vm?.almanac || {};
    return t(lang, 'tts.almanac', {
      sunrise: almanac.sunrise || '—',
      sunset: almanac.sunset || '—',
      daylight: almanac.daylight || '—',
      high: almanac.high || '—',
      low: almanac.low || '—',
    });
  }
  if (p === 'air-page') {
    const air = extra.air;
    if (!air || air.aqi === null || air.aqi === undefined) return t(lang, 'tts.airUnavailable');
    return t(lang, 'tts.air', {
      category: air.category?.label || '',
      aqi: air.aqi,
      primary: air.primary ? `${air.primary.label} ${air.primary.value}` : '—',
    });
  }
  if (p === 'radar-page') return t(lang, 'tts.radar');
  if (p === 'zoomed-radar-page') return t(lang, 'tts.radarZoom');
  if (p === 'single-alert-page' || p === 'multiple-alerts-page') {
    const alert = extra.alerts?.[0];
    if (!alert) return '';
    const area = alert.area ? `${alert.area}. ` : '';
    const until = formatAlertTime(alert.ends || alert.expires, lang);
    const label = alert.source === 'GDACS' && alert.eventType
      ? gdacsEventName(alert.eventType, lang)
      : alert.event || '';
    const said = t(lang, 'tts.alert', {
      event: label,
      area,
      until: until
        ? t(lang, 'tts.alertUntil', { time: until })
        : '',
      headline: alert.headline || '',
    });
    // Then the issuing office's own words — instruction first, because that is
    // the part a viewer has to act on. The alert page is held open long enough
    // for all of it (see `alertHold` in app.js).
    const clean = (value) => String(value || '').replace(/\s+/g, ' ').trim();
    const body = [clean(alert.instruction), clean(alert.description)]
      .filter(Boolean)
      .join(' ')
      .slice(0, ALERT_SPEECH_CHARS);
    return body ? `${said} ${body}` : said;
  }
  return '';
}

/**
 * Rough speaking time for a script, so the show can hold a page long enough for
 * the voice to finish instead of cutting the last sentence off.
 * Measured from the endpoint: ~14 characters per second at `ttsspeed=0.92`,
 * plus one network round trip per chunk.
 */
export function estimateSpeechMs(text, { charsPerSecond = 12, latencyMs = 900 } = {}) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return 0;
  const chunks = chunkText(clean).length;
  const spoken = clean.length / Math.max(1, charsPerSecond) * 1000;
  return Math.round(spoken + chunks * latencyMs);
}

/** Cloud narration queue. */
export class Speech {
  constructor({ onStart, onEnd, onError } = {}) {
    this.voice = voiceById('off');
    this.audio = null;
    this.queue = [];
    this.running = false;
    this.token = 0;
    this.settle = null;
    this.abortPlay = null;
    this.preloader = null;
    /* Measured from real playback, so slow voices/links adjust the timing. */
    this.rateCharsPerSecond = null;
    this.latencyMs = null;
    this.chunkTimeoutMs = 20000;
    /* Set when a script fails outright; speak() stays quiet until it passes. */
    this.retryAt = 0;
    this.onStart = onStart || (() => {});
    this.onEnd = onEnd || (() => {});
    this.onError = onError || (() => {});
  }

  get enabled() {
    return Boolean(this.voice && (this.voice.cloud || this.voice.tl));
  }

  /** True while a script is queued or playing. */
  get speaking() {
    return this.running || this.queue.length > 0;
  }

  setVoice(id) {
    this.voice = voiceById(id);
    if (!this.enabled) this.cancel();
  }

  /**
   * Speak a full script, replacing whatever is playing.
   * @returns {Promise<boolean>} true when every chunk finished, false when the
   *   script was cancelled, empty or the voice is off. The show awaits this so
   *   the page does not change while the sentence is still being read.
   */
  speak(text) {
    if (!this.enabled) return Promise.resolve(false);
    if (Date.now() < this.retryAt) return Promise.resolve(false);
    const chunks = chunkText(text, chunkLimitFor(this.voice));
    if (!chunks.length) return Promise.resolve(false);
    this.cancel();
    const token = this.token;
    this.queue = chunks;
    const done = new Promise((resolve) => {
      this.settle = resolve;
    });
    this.drain(token);
    return done;
  }

  finish(ok) {
    const settle = this.settle;
    this.settle = null;
    if (settle) settle(Boolean(ok));
  }

  cancel() {
    const wasRunning = this.running;
    this.token += 1;
    this.queue = [];
    this.running = false;
    if (this.abortPlay) {
      const abort = this.abortPlay;
      this.abortPlay = null;
      abort();
    }
    if (this.audio) {
      try {
        this.audio.onended = null;
        this.audio.onerror = null;
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {
        /* nothing playing */
      }
    }
    this.finish(false);
    // A cancel in the middle of a sentence has to release the music duck,
    // otherwise the soundtrack stays quiet for the rest of the show.
    if (wasRunning) this.onEnd(false);
  }

  /**
   * Speaking time for a script using the measured rate once one chunk has
   * played, and the documented defaults before that.
   */
  estimate(text) {
    return estimateSpeechMs(text, {
      charsPerSecond: this.rateCharsPerSecond || undefined,
      latencyMs: this.latencyMs == null ? undefined : this.latencyMs,
    });
  }

  /** Learn from a chunk that really played (voice pace and request latency). */
  learn(chars, stats) {
    if (!stats || !Number.isFinite(stats.playedMs) || stats.playedMs < 400) return;
    const rate = Math.min(22, Math.max(6, (chars / stats.playedMs) * 1000));
    this.rateCharsPerSecond = this.rateCharsPerSecond
      ? this.rateCharsPerSecond * 0.6 + rate * 0.4
      : rate;
    if (Number.isFinite(stats.latencyMs)) {
      const latency = Math.min(5000, Math.max(0, stats.latencyMs));
      this.latencyMs = this.latencyMs == null ? latency : this.latencyMs * 0.6 + latency * 0.4;
    }
  }

  urlFor(text, tl) {
    const params = new URLSearchParams({
      ie: 'UTF-8',
      client: 'tw-ob',
      tl,
      q: text,
      ttsspeed: '0.92',
    });
    return `https://translate.google.com/translate_tts?${params.toString()}`;
  }

  playOnce(url, token = this.token) {
    return new Promise((resolve, reject) => {
      if (!this.audio) this.audio = new Audio();
      const audio = this.audio;
      const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const startedAt = now();
      let playedAt = null;
      let settled = false;
      let timer = null;
      const clearTimer = () => {
        if (timer) clearTimeout(timer);
        timer = null;
      };
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimer();
        audio.onended = null;
        audio.onerror = null;
        const endedAt = now();
        resolve({
          latencyMs: playedAt === null ? null : playedAt - startedAt,
          playedMs: playedAt === null ? null : endedAt - playedAt,
        });
      };
      const fail = (event) => {
        if (settled) return;
        settled = true;
        clearTimer();
        audio.onended = null;
        audio.onerror = null;
        // A cancelled chunk is not a failure: do not toast "voice
        // unavailable" when the show simply moved on.
        if (token !== this.token) resolve({ latencyMs: null, playedMs: null });
        else reject(new Error(event?.type || 'audio error'));
      };
      this.abortPlay = () => {
        if (settled) return;
        settled = true;
        clearTimer();
        resolve({ latencyMs: null, playedMs: null });
      };
      audio.onended = done;
      audio.onerror = fail;
      // A chunk that never starts (a hung request) must not freeze the show.
      timer = setTimeout(() => fail({ type: 'timeout' }), this.chunkTimeoutMs);
      try {
        audio.src = url;
        audio.load();
        const played = audio.play();
        if (played && typeof played.then === 'function') {
          played.then(() => {
            if (playedAt === null) playedAt = now();
          }).catch(fail);
        } else {
          playedAt = now();
        }
      } catch (error) {
        fail(error);
      }
    });
  }

  /**
   * Warm the HTTP cache for the chunk that comes next. Playback latency is the
   * main reason a sentence ran past the end of its page, so the next request is
   * started while the current chunk is still playing.
   */
  prefetch(text) {
    if (!text || Date.now() < this.retryAt) return;
    const chunks = chunkText(text, chunkLimitFor(this.voice));
    if (!chunks.length) return;
    if (this.voice.cloud) {
      // A POST cannot be warmed through an <audio> element; start the request
      // itself so the audio is ready when its turn comes. Rendered audio is
      // cached, so this also spends the daily quota only once per sentence.
      chunks.forEach((chunk) => cloudAudioUrl(chunk, this.voice).catch(() => {}));
      return;
    }
    if (typeof Audio !== 'function') return;
    try {
      if (!this.preloader) this.preloader = new Audio();
      const code = this.voice.tl || this.voice.fallbackTl;
      this.preloader.preload = 'auto';
      this.preloader.src = this.urlFor(chunks[0], code);
      this.preloader.load();
    } catch {
      /* prefetching is best effort */
    }
  }

  async playChunk(text, token = this.token) {
    if (this.voice.cloud) {
      try {
        const url = await cloudAudioUrl(text, this.voice);
        // The show may have moved on while the audio was rendering.
        if (token !== this.token) return { latencyMs: null, playedMs: null };
        return await this.playOnce(url, token);
      } catch (error) {
        console.warn('[IntelliStar] cloud narration unavailable, using the fallback voice', error);
      }
    }
    const codes = [this.voice.tl, this.voice.fallbackTl].filter(Boolean)
      .filter((code, index, list) => list.indexOf(code) === index);
    let lastError = null;
    for (const code of codes) {
      try {
        return await this.playOnce(this.urlFor(text, code), token);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('tts failed');
  }

  async drain(token) {
    this.running = true;
    this.onStart();
    let failed = false;
    let index = 0;
    while (this.queue.length && token === this.token) {
      const chunk = this.queue[0];
      this.prefetch(this.queue[1]);
      try {
        const stats = await this.playChunk(chunk, token);
        this.learn(chunk.length, stats);
      } catch (error) {
        failed = true;
        // The very first chunk failing means the service is unreachable, so
        // there is no point in going on. A later chunk failing (a 403 or a
        // dropped connection) should not swallow the rest of the script.
        if (index === 0) this.retryAt = Date.now() + VOICE_RETRY_MS;
        this.onError(error);
        if (index === 0) break;
      }
      if (token !== this.token) return;
      this.queue.shift();
      index += 1;
    }
    // Superseded or cancelled: cancel() already cleaned up and settled.
    if (token !== this.token) return;
    this.running = false;
    this.abortPlay = null;
    this.queue = [];
    this.onEnd(failed);
    this.finish(!failed);
  }
}
