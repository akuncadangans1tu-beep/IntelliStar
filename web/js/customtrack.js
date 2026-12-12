/**
 * customtrack.js — the "your own music" control on the setup screen.
 *
 * One gesture, three ways in: click the drop zone, drop a file anywhere on the
 * console, or paste nothing at all and keep the built-in music. Whatever arrives
 * is checked, measured, handed to the music engine and (when the browser allows)
 * kept in IndexedDB for the next broadcast. The page never uploads it.
 *
 * The module owns the DOM wiring; `trackstore.js` owns the storage and the pure
 * checks; `music.js` owns playback. That split is why the awkward parts —
 * an undecodable file, a private window with no storage — each have one place to
 * report from.
 */

import { t } from './i18n.js';
import {
  MAX_TRACK_BYTES,
  clearTrack,
  formatBytes,
  formatDuration,
  loadTrack,
  saveTrack,
  validateTrackFile,
} from './trackstore.js';

const byId = (id) => document.getElementById(id);

/** Long enough for a big file off a slow disk, short enough not to hang. */
const PROBE_TIMEOUT = 12000;

/**
 * Ask the browser to decode the file's header.
 *
 * The `accept` attribute is a hint, not a promise: a `.m4a` can carry a codec
 * the browser has no decoder for, and the failure only shows up when the media
 * element tries. Returns the duration in seconds, or rejects.
 */
function probeAudio(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      audio.removeAttribute('src');
      try {
        audio.load();
      } catch {
        /* nothing was loaded */
      }
      URL.revokeObjectURL(url);
      fn(value);
    };
    const timer = setTimeout(() => finish(reject, new Error('timeout')), PROBE_TIMEOUT);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
        // Streamed containers can report Infinity until played; that is still
        // playable, so accept it with an unknown length.
        finish(resolve, 0);
      } else {
        finish(resolve, audio.duration);
      }
    });
    audio.addEventListener('error', () => finish(reject, new Error('undecodable')));
    audio.src = url;
  });
}

export class CustomTrack {
  /**
   * @param {object} options
   * @param {import('./music.js').Music} options.music engine to feed
   * @param {() => string} options.getLang current UI language
   */
  constructor({ music, getLang }) {
    this.music = music;
    this.getLang = getLang;
    this.url = null;
    this.meta = null;
    this.wired = false;
    this.busy = false;
  }

  lang() {
    return this.getLang() === 'en' ? 'en' : 'id';
  }

  /** True while the listener's own file is the soundtrack. */
  get active() {
    return Boolean(this.url);
  }

  say(key, vars = {}, type = '') {
    const el = byId('track-status');
    if (!el) return;
    el.textContent = t(this.lang(), key, vars);
    el.classList.toggle('is-error', type === 'error');
    el.classList.toggle('is-ok', type === 'ok');
    this.reveal(el);
  }

  /**
   * Keep a message out from under the pinned Start button.
   *
   * `scrollIntoView` is not enough: on a short window the button and its scrim
   * are *fixed* over the bottom of the scrollport, so the element is inside the
   * viewport while being invisible. The band they occupy is reserved by hand.
   */
  reveal(el) {
    const setup = byId('setup');
    if (!setup || !el) return;
    const rect = el.getBoundingClientRect();
    const reserved = 220;
    const overflow = rect.bottom - (window.innerHeight - reserved);
    if (overflow <= 0) return;
    setup.scrollTop += Math.min(overflow + 14, setup.scrollHeight - setup.clientHeight - setup.scrollTop);
  }

  /** Show the chosen file next to the drop zone. */
  render() {
    const row = byId('track-current');
    const name = byId('track-name');
    if (!row || !name) return;
    if (!this.meta) {
      row.hidden = true;
      name.textContent = '';
      return;
    }
    const parts = [this.meta.name, formatBytes(this.meta.size)];
    if (this.meta.duration > 0) parts.push(formatDuration(this.meta.duration));
    name.textContent = parts.join(' · ');
    name.title = this.meta.name;
    row.hidden = false;
  }

  /** Wire the controls once. Safe to call on every boot. */
  wire() {
    if (this.wired) return;
    const drop = byId('track-drop');
    const input = byId('track-input');
    const clear = byId('track-clear');
    if (!drop || !input) return;
    this.wired = true;

    drop.addEventListener('click', (event) => {
      if (event.target === input) return;
      input.click();
    });

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      // Reset so choosing the same file twice still fires `change`.
      input.value = '';
      if (file) this.useFile(file);
    });

    clear?.addEventListener('click', () => this.clear());

    // Dropping on the zone highlights it…
    const over = (event) => {
      if (!this.hasFiles(event)) return;
      event.preventDefault();
      drop.classList.add('is-over');
      this.say('setup.trackDrop');
    };
    drop.addEventListener('dragenter', over);
    drop.addEventListener('dragover', over);
    drop.addEventListener('dragleave', () => {
      drop.classList.remove('is-over');
      this.say(this.meta ? 'setup.trackActive' : 'setup.trackHint', this.vars());
    });

    // …but the whole console accepts the file, because aiming at a small box
    // while dragging is a needless skill test.
    const setup = byId('setup');
    const target = setup || drop;
    const highlight = (event) => {
      if (!this.hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      drop.classList.add('is-over');
      this.say('setup.trackDrop');
    };
    target.addEventListener('dragenter', highlight);
    target.addEventListener('dragover', highlight);
    target.addEventListener('dragleave', (event) => {
      if (event.relatedTarget && target.contains(event.relatedTarget)) return;
      drop.classList.remove('is-over');
      this.say(this.meta ? 'setup.trackActive' : 'setup.trackHint', this.vars());
    });
    target.addEventListener('drop', (event) => {
      if (!this.hasFiles(event)) return;
      event.preventDefault();
      drop.classList.remove('is-over');
      const file = event.dataTransfer?.files?.[0];
      if (file) this.useFile(file);
    });

    // A file dropped outside the console must not navigate away from the app.
    document.addEventListener('dragover', (event) => {
      if (this.hasFiles(event)) event.preventDefault();
    });
    document.addEventListener('drop', (event) => {
      if (this.hasFiles(event)) event.preventDefault();
    });
  }

  hasFiles(event) {
    const types = event?.dataTransfer?.types;
    if (!types) return false;
    return Array.from(types).includes('Files');
  }

  vars() {
    return this.meta
      ? {
        name: this.meta.name,
        size: formatBytes(this.meta.size),
        duration: this.meta.duration > 0 ? formatDuration(this.meta.duration) : '—',
      }
      : {};
  }

  /**
   * Take a file the user chose (input or drop).
   *
   * Every failure is answered in the console's own words rather than thrown at
   * the developer console: a wrong file is a mistake, not a crash.
   */
  async useFile(file) {
    if (this.busy) return;
    const check = validateTrackFile(file);
    if (!check.ok) {
      const key = {
        empty: 'setup.trackEmpty',
        tooLarge: 'setup.trackTooLarge',
        notAudio: 'setup.trackNotAudio',
      }[check.reason] || 'setup.trackFailed';
      this.say(key, { limit: Math.round(MAX_TRACK_BYTES / (1024 * 1024)) }, 'error');
      return;
    }

    this.busy = true;
    byId('track-drop')?.classList.add('is-busy');
    this.say(this.meta ? 'setup.trackActive' : 'setup.trackHint', this.vars());
    let duration = 0;
    try {
      duration = await probeAudio(file);
    } catch {
      this.busy = false;
      byId('track-drop')?.classList.remove('is-busy');
      this.say('setup.trackUnsupported', {}, 'error');
      return;
    }

    this.apply(file, { name: file.name || 'audio', size: Number(file.size) || 0, duration });
    const stored = await saveTrack(file, duration);
    this.busy = false;
    byId('track-drop')?.classList.remove('is-busy');
    if (!stored) {
      this.say('setup.trackSessionOnly', {}, '');
      return;
    }
    this.say('setup.trackActive', this.vars(), 'ok');
  }

  /** Point the engine at a file and remember it for the UI. */
  apply(file, meta) {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(file);
    this.meta = meta;
    this.music.setTrack(this.url);
    this.render();
  }

  /** Back to the generated music. */
  async clear() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.meta = null;
    this.music.setTrack(null);
    this.render();
    await clearTrack();
    this.say('setup.trackCleared', {}, '');
  }

  /**
   * Load the track kept from the previous visit.
   *
   * Runs on boot, before the console is shown: a listener who picked a track
   * last week should not have to pick it again.
   */
  async restore() {
    this.wire();
    let record = null;
    try {
      record = await loadTrack();
    } catch {
      record = null;
    }
    if (!record || !record.blob) {
      this.say('setup.trackHint');
      return;
    }
    this.apply(record.blob, {
      name: record.name || 'audio',
      size: Number(record.size) || 0,
      duration: Number(record.duration) || 0,
    });
    this.say('setup.trackActive', this.vars(), 'ok');
  }

  /** Re-render after a language switch. */
  relabel() {
    if (this.meta) this.say('setup.trackActive', this.vars(), 'ok');
    else {
      const status = byId('track-status');
      status?.classList.remove('is-error', 'is-ok');
      this.say('setup.trackHint');
    }
  }
}
