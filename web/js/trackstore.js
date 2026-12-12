/**
 * trackstore.js — the listener's own background music.
 *
 * The broadcast has always carried a synthesized backing track (see
 * `music.js`); this adds the option to drop an audio file on the setup screen
 * and have that play instead, for the whole show, in a loop.
 *
 * The file never leaves the device and never goes near the server: it is stored
 * in IndexedDB as a Blob and handed to an `<audio>` element through an object
 * URL. That means it also survives a reload — a track you picked yesterday is
 * still there today — without ever being uploaded anywhere.
 *
 * Everything here is guarded: private browsing modes disable IndexedDB, some
 * browsers refuse to decode a container even when the extension says otherwise,
 * and a 200 MB file is a mistake rather than a request. Each of those has its
 * own answer, and the caller shows it.
 */

const DB_NAME = 'intellistar.audio';
const DB_VERSION = 1;
const STORE = 'tracks';
const KEY = 'custom';

/** A three-minute 320 kbps MP3 is ~7 MB; 40 MB leaves room without inviting a
 *  full album. */
export const MAX_TRACK_BYTES = 40 * 1024 * 1024;

/** Extensions worth accepting when the browser reports no MIME type at all
 *  (Windows reports "" for `.m4a` and `.opus` often enough to matter). */
const AUDIO_EXTENSIONS = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba|webm)$/i;

/**
 * Is this file usable as background music?
 *
 * Pure, so it can be tested without a browser: the caller passes the three
 * facts a `File` carries and gets back `{ok}` or `{ok:false, reason}`.
 */
export function validateTrackFile({ name = '', type = '', size = 0 } = {}) {
  const bytes = Number(size) || 0;
  if (bytes <= 0) return { ok: false, reason: 'empty' };
  if (bytes > MAX_TRACK_BYTES) return { ok: false, reason: 'tooLarge' };
  const looksAudio = /^audio\//i.test(type) || AUDIO_EXTENSIONS.test(name);
  if (!looksAudio) return { ok: false, reason: 'notAudio' };
  return { ok: true };
}

/** "3:07" — the length shown next to the file name. */
export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/** "4,1 MB" / "4.1 MB" — enough to recognise the file. */
export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('no indexedDB'));
      return;
    }
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('indexedDB failed'));
    request.onblocked = () => reject(new Error('indexedDB blocked'));
  });
}

/**
 * Keep the file for next time.
 *
 * Returns `false` when the browser will not store it (private mode, quota,
 * disabled storage) — the track still plays for this session, the caller just
 * says it will not be remembered.
 */
export async function saveTrack(file, duration = 0) {
  let db;
  try {
    db = await openDb();
  } catch {
    return false;
  }
  try {
    const record = {
      name: String(file.name || 'audio'),
      type: String(file.type || ''),
      size: Number(file.size) || 0,
      duration: Number(duration) || 0,
      savedAt: Date.now(),
      blob: file,
    };
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).put(record, KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    return true;
  } catch {
    return false;
  } finally {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  }
}

/** The stored file, or `null` — never throws. */
export async function loadTrack() {
  let db;
  try {
    db = await openDb();
  } catch {
    return null;
  }
  try {
    const record = await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readonly');
      const request = transaction.objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
    if (!record || !record.blob) return null;
    return record;
  } catch {
    return null;
  } finally {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  }
}

/** Forget the stored file. Silently fine when there is nothing to forget. */
export async function clearTrack() {
  let db;
  try {
    db = await openDb();
  } catch {
    return false;
  }
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).delete(KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    return true;
  } catch {
    return false;
  } finally {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  }
}
