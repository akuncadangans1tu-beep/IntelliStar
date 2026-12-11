/**
 * tts.js — spoken narration for the broadcast.
 *
 * This deliberately does **not** use `speechSynthesis`: the device voice
 * depends on whatever the OS has installed (often missing Indonesian, and
 * robotic on low-end hardware). Instead the narration is synthesised by a
 * cloud endpoint and played through an <audio> element, so every device with
 * an internet connection hears the same voice.
 *
 * The free endpoint behind Google Translate only renders ~200 characters per
 * request, so text is split into small chunks that are queued and played one
 * after another. `tl` selects the accent: `id` (Indonesian), `en-US`
 * (American) and `en-GB` (British).
 */

import { t } from './i18n.js';

export const TTS_VOICES = [
  { id: 'off', label: 'tts.off', tl: null, lang: null },
  { id: 'id', label: 'tts.id', tl: 'id', fallbackTl: 'id', lang: 'id' },
  { id: 'en-US', label: 'tts.enUS', tl: 'en-US', fallbackTl: 'en', lang: 'en' },
  { id: 'en-GB', label: 'tts.enGB', tl: 'en-GB', fallbackTl: 'en-GB', lang: 'en' },
];

export function voiceById(id) {
  return TTS_VOICES.find((voice) => voice.id === id) || TTS_VOICES[0];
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
  const place = vm?.place?.name || '';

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
  if (p === 'radar-page') return t(lang, 'tts.radar');
  if (p === 'zoomed-radar-page') return t(lang, 'tts.radarZoom');
  if (p === 'single-alert-page' || p === 'multiple-alerts-page') {
    const alert = extra.alerts?.[0];
    if (!alert) return '';
    return t(lang, 'tts.alert', {
      event: alert.event || '',
      headline: alert.headline || '',
    });
  }
  return '';
}

/**
 * Rough speaking time for a script, so the show can hold a page long enough for
 * the voice to finish instead of cutting the last sentence off.
 * Measured from the endpoint: ~14 characters per second at `ttsspeed=0.92`,
 * plus one network round trip per chunk.
 */
export function estimateSpeechMs(text, { charsPerSecond = 14, latencyMs = 550 } = {}) {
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
    this.onStart = onStart || (() => {});
    this.onEnd = onEnd || (() => {});
    this.onError = onError || (() => {});
  }

  get enabled() {
    return Boolean(this.voice.tl);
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
    const chunks = chunkText(text);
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
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        resolve();
      };
      const fail = (event) => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        // A cancelled chunk is not a failure: do not toast "voice
        // unavailable" when the show simply moved on.
        if (token !== this.token) resolve();
        else reject(new Error(event?.type || 'audio error'));
      };
      this.abortPlay = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      audio.onended = done;
      audio.onerror = fail;
      try {
        audio.src = url;
        audio.load();
        const played = audio.play();
        if (played && typeof played.then === 'function') {
          played.catch(fail);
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
    if (!text || typeof Audio !== 'function') return;
    try {
      if (!this.preloader) this.preloader = new Audio();
      const code = this.voice.tl || this.voice.fallbackTl;
      this.preloader.preload = 'auto';
      this.preloader.src = this.urlFor(text, code);
      this.preloader.load();
    } catch {
      /* prefetching is best effort */
    }
  }

  async playChunk(text, token = this.token) {
    const codes = [this.voice.tl, this.voice.fallbackTl].filter(Boolean)
      .filter((code, index, list) => list.indexOf(code) === index);
    let lastError = null;
    for (const code of codes) {
      try {
        await this.playOnce(this.urlFor(text, code), token);
        return;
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
        await this.playChunk(chunk, token);
      } catch (error) {
        failed = true;
        this.onError(error);
        // The very first chunk failing means the service is unreachable, so
        // there is no point in going on. A later chunk failing (a 403 or a
        // dropped connection) should not swallow the rest of the script.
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
