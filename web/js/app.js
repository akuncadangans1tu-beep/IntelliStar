/**
 * app.js — IntelliStar sequence engine and UI controller.
 *
 * The broadcast is a chain of full-screen "pages" (Now, Radar, Today, Tonight,
 * Tomorrow, 7 Day) driven by presentation flavors inspired by renderE's
 * Local_* product model. The visual layer is the 2013 IntelliStar recreation
 * from qconrad/intellistar-emulator (MIT).
 */

import { t, applyTranslations, langTag, normalizeLang, LANGS } from './i18n.js';
import { captureFrame, snapshotName } from './snapshot.js';
import { shareLink, toQuery, fromQuery } from './share.js';
import { ALERT_HOLD_MAX_MS, alertHoldMs, isAlertPage, narrationHoldMs } from './timing.js';
import {
  MAX_ROTATION,
  addPlace as addRotationPlace,
  describeRing,
  isRotating,
  nextPlace as nextRotationPlace,
  removePlace as removeRotationPlace,
} from './rotation.js';
import {
  aYearAgo,
  buildAirQuality,
  buildLastYear,
  buildRegionalModel,
  buildViewModel,
  localTimeParts,
} from './weather.js';
import {
  fetchAirQuality,
  fetchAlerts,
  fetchArchiveRaw,
  fetchForecastRaw,
  fetchMultiPointCurrent,
  fetchNearbyCities,
  networkPlace,
  reversePlace,
  searchPlaces,
} from './api.js';
import { generateDemoForecast, sampleAlert } from './demo.js';
import { applyScene, preloadScenePhotos, resetScene, sceneSubjectFor } from './scene.js';
import { CustomTrack } from './customtrack.js';
import { Music } from './music.js';
import { Radar } from './radar.js';
import {
  QUICK_PLACES,
  haversineKm,
  nearbyPlaces,
  placeFromTimezone,
  searchLocalPlaces,
  repairStoredPlace,
} from './places.js';
import { buildSegments, fitDuration } from './flavors.js';
import { prefersLiteMode, applyLiteClass } from './perf.js';
import { Speech, estimateSpeechMs, loadVoices, ttsVoiceList, voiceById, voiceLabel } from './tts.js';
import { greetingFor, narrationFor } from './narration.js';
import {
  BroadcastRecorder,
  RECORD_FPS_OPTIONS,
  RECORD_LIMITS,
  RECORD_QUALITIES,
  downloadBlob,
  formatBytes,
  formatDuration,
  captureBlockedHere,
  recordingSupported,
  supportedFormats,
} from './record.js';
import { Regional } from './regional.js';
import { openMapPicker } from './mappicker.js';
import {
  eventCode,
  formatAlertTime,
  gdacsEventName,
  sameHeader,
  sortAlerts,
} from './alerts.js';

import { AttentionSignal } from './eas.js';

const $ = (id) => document.getElementById(id);
const SETTINGS_KEY = 'intellistar.settings.v1';


const state = {
  lang: 'id',
  units: 'metric',
  flavor: 'auto',
  duration: 'auto',
  ldl: 'both',
  // 'classic' = Visual Hitam, 'xd' = Visual Putih (IntelliStar 2 XD),
  // 'gen1' = Visual Generasi 1 (IntelliStar 1 blue package).
  visual: 'classic',
  music: true,
  /* The attention signal before a real warning. On by default, and never for
     the labelled sample bulletin. */
  easTone: true,
  loop: false,
  lite: false,
  /* Preview switches: force sample data / one sample alert so those two states
     can be looked at without waiting for a network failure or a real warning. */
  forceDemo: false,
  forceAlert: false,
  tts: 'id',
  record: { quality: '1080', fps: 30, audio: true, mode: 'video', format: 'auto', limit: 'off' },
  raw: null,
  /* The towns the broadcast takes turns airing, if any. */
  rotation: { enabled: false, places: [] },
  /* The same day a year ago, for the "A year ago today" page. */
  lastYear: null,
  vmAlt: {},
  greeting: '',
  crawl: '',
  place: { ...QUICK_PLACES[0] },
  vm: null,
  alerts: [],
  air: null,
  regional: null,
  demo: false,
  starting: false,
  segments: [],
  logoOrder: [],
};

/* Where the show is, so a hidden tab can pause and resume it. */
const stage = {
  active: false,
  segments: [],
  index: 0,
  pausedIndex: null,
};

const music = new Music();

/* The listener's own soundtrack, if they left one on the console. */
const customTrack = new CustomTrack({ music, getLang: () => state.lang });

/* The EAS attention signal: once per show, real warnings only. */
const attention = new AttentionSignal();
let attentionPlayed = false;
// A browser that refuses to start the file says nothing on its own: the element
// is there, the file is fine, and nothing comes out.
music.onBlocked = () => toast(t(state.lang, 'setup.trackTap'), 6500);

/* A voice that cannot be reached used to raise this toast on every page of the
   show, which looked like the whole broadcast was failing. The player already
   stops asking for two minutes after the first failure (see tts.js), so one
   notice per outage is enough. */
let voiceWarningShown = false;

const speech = new Speech({
  onStart: () => music.duck(true),
  onEnd: () => music.duck(false),
  onError: () => {
    music.duck(false);
    if (voiceWarningShown) return;
    voiceWarningShown = true;
    toast(t(state.lang, 'tts.unavailable'));
  },
});

let runToken = 0;

/* Narration timing. The spoken script is synthesised in the cloud, so it often
   runs a second or two longer than the page's own duration. Rather than cutting
   the sentence off, the page holds until the voice is done — with hard caps so a
   stalled request can never freeze the show. */
const GREETING_HOLD_MS = 2700;
const GREETING_GRACE_MS = 4500;
/* Hard cap only for a chunk that hangs; normal narration is waited for, so a
   slow voice is heard to the end instead of being cut at the page boundary. */
const NARRATION_HARD_CAP_MS = 30000;
/* The alert page is held for the whole reading, so the wait for the voice gets
   its own, longer cap. See `timing.js` for the page lengths themselves. */
const ALERT_NARRATION_CAP_MS = ALERT_HOLD_MAX_MS + 30000;
const timers = new Map();
let clockTimer = null;
let musicTimer = null;
let toastTimer = null;
let hintTimer = null;
let searchTimer = null;
let searchToken = 0;
let activeSuggestion = -1;
let suggestionsData = [];

/* ================================================================== *
 * Settings
 * ================================================================== */

/* Bumped when a stored choice would now mean something different. Version 1
   builds wrote `flavor: 'compact'` for a show that had no map, regional map,
   almanac or air-quality page; that choice silently hid whole sections.
   Version 3 moved narration to the neural voices; version 4 split the old
   `en-US` id (EAS Tools James) from Google's US voice of the same name. */
const SETTINGS_VERSION = 4;

/* What a fresh install narrates with: the neural Indonesian voice the catalogue
   leads with. The Google voices stay selectable, they are just no longer the
   default — they sounded like a 2010 phone menu. */
const DEFAULT_VOICE = { id: 'id-ID-GadisNeural', lang: 'id' };

/* The old ids named a provider, not a voice. Anyone who never touched the
   setting gets the natural neural voice in their language; anyone who did pick
   a voice keeps it, because the id they chose is stored verbatim. */
const VOICE_MIGRATION = {
  id: 'id-ID-GadisNeural',
  'en-GB': 'en-GB-SoniaNeural',
};

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (!saved) {
      // Bahasa Indonesia is the default for this emulator.
      state.lang = 'id';
      state.lite = prefersLiteMode();
      // The natural neural voice, not the robotic stand-in.
      state.tts = DEFAULT_VOICE.id;
      return;
    }
    state.lang = normalizeLang(saved.lang);
    state.units = saved.units === 'imperial' ? 'imperial' : 'metric';
    state.flavor = ['auto', 'full', 'compact', 'storm'].includes(saved.flavor) ? saved.flavor : 'auto';
    // Settings written before version 2 must not keep hiding the map pages.
    if ((saved.v || 1) < 2) state.flavor = 'auto';
    state.duration = ['auto', '60', '90', '120'].includes(saved.duration) ? saved.duration : 'auto';
    state.ldl = ['both', 'obs', 'crawl', 'off'].includes(saved.ldl) ? saved.ldl : 'both';
    state.visual = VISUALS.includes(saved.visual) ? saved.visual : 'classic';
    state.music = saved.music !== false;
    state.loop = saved.loop === true;
    if (saved.rotation && typeof saved.rotation === 'object') {
      const places = Array.isArray(saved.rotation.places) ? saved.rotation.places : [];
      state.rotation = {
        enabled: saved.rotation.enabled === true,
        // Re-apply the ring rules on the way in: a saved file edited by hand
        // must not be able to put fifty towns in the rotation.
        places: places.slice(0, MAX_ROTATION).filter((place) => Number.isFinite(Number(place?.lat))),
      };
    }
    state.greeting = typeof saved.greeting === 'string' ? saved.greeting : '';
    state.crawl = typeof saved.crawl === 'string' ? saved.crawl : '';
    state.lite = typeof saved.lite === 'boolean' ? saved.lite : prefersLiteMode();
    state.forceDemo = saved.forceDemo === true;
    state.forceAlert = saved.forceAlert === true;
    state.tts = typeof saved.tts === 'string' && saved.tts
      ? saved.tts
      : (state.lang === 'en' ? 'en-US-AriaNeural' : DEFAULT_VOICE.id);
    if (saved.record && typeof saved.record === 'object') {
      state.record = {
        quality: RECORD_QUALITIES.some((q) => q.id === saved.record.quality) ? saved.record.quality : '1080',
        fps: RECORD_FPS_OPTIONS.includes(Number(saved.record.fps)) ? Number(saved.record.fps) : 30,
        audio: saved.record.audio !== false,
        mode: saved.record.mode === 'audio' ? 'audio' : 'video',
        format: ['auto', 'webm', 'mp4'].includes(saved.record.format) ? saved.record.format : 'auto',
        limit: RECORD_LIMITS.some((l) => l.id === saved.record.limit) ? saved.record.limit : 'off',
      };
    }
    if ((saved.v || 1) < 3) state.tts = VOICE_MIGRATION[state.tts] || state.tts;
    // Before version 4 the id `en-US` named the EAS Tools voice, not Google's.
    // Anyone who picked it meant James, and James still exists under his own id.
    if ((saved.v || 1) < 4 && state.tts === 'en-US') state.tts = 'james';
    if (saved.place && Number.isFinite(saved.place.lat) && Number.isFinite(saved.place.lon)) {
      // Older builds could store the wrong country for a region name.
      state.place = repairStoredPlace(saved.place);
    }
  } catch {
    /* ignore corrupted storage */
  }
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      v: SETTINGS_VERSION,
      lang: state.lang,
      units: state.units,
      flavor: state.flavor,
      duration: state.duration,
      ldl: state.ldl,
      visual: state.visual,
      music: state.music,
      easTone: state.easTone,
      loop: state.loop,
      rotation: state.rotation,
      lite: state.lite,
      forceDemo: state.forceDemo,
      forceAlert: state.forceAlert,
      tts: state.tts,
      record: state.record,
      greeting: state.greeting,
      crawl: state.crawl,
      place: state.place,
    }));
  } catch {
    /* storage may be unavailable */
  }
}

/* ================================================================== *
 * Small UI helpers
 * ================================================================== */

function setStatus(message, type = 'info', action = null) {
  const el = $('setup-status');
  if (!el) return;
  el.textContent = message || '';
  el.style.color = type === 'error' ? '#ff9d8a' : type === 'ok' ? '#8fe0b5' : '#f0c674';
  // Some failures are not fixable by retrying: the useful next step is one
  // click away, so put that click in the message itself instead of describing
  // where the button is.
  if (action && action.label && typeof action.onClick === 'function') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'status-action';
    button.textContent = action.label;
    button.addEventListener('click', action.onClick);
    el.append(' ', button);
  }
}

function toast(message, ms = 2600) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), ms);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * The Generation 1 LDL tab is a fixed-width box in the reference layout, sized
 * for "NOW". Translated, the label is longer — Indonesian "Sekarang", French
 * "Maintenant" — and used to spill out of the tab, where dark type on the dark
 * bar made it look like a broken word ("SEKAR"). Let the tab take the width its
 * label needs and move the place name along with it.
 */
function syncLdlNowTab() {
  const tab = $('ldl-now');
  const city = $('ldl-city');
  if (!tab || !city) return;
  tab.style.fontSize = '';
  city.style.left = '';
  // 0 when the tab is hidden: this skin is not on screen, leave the defaults.
  if (!tab.offsetWidth) return;
  // Cap the plate at 108px so a long label shrinks its type instead of stealing
  // half of the place name's room, then move the name past whatever it became.
  let size = parseFloat(getComputedStyle(tab).fontSize) || 19;
  while (size > 12 && tab.offsetWidth > 108) {
    size -= 0.5;
    tab.style.fontSize = `${size}px`;
  }
  const width = Math.ceil(tab.offsetWidth);
  if (width > 76) city.style.left = `${width + 14}px`;
}

function refreshI18n() {
  // The document's own language matters even when every string is already set:
  // it decides which face the browser reaches for when a glyph is missing from
  // the broadcast font, and what a screen reader announces.
  document.documentElement.lang = state.lang;
  applyTranslations(document, state.lang);
  const greetingInput = $('greeting-input');
  const crawlInput = $('crawl-input');
  if (greetingInput) greetingInput.placeholder = t(state.lang, 'greeting.default');
  if (crawlInput) {
    crawlInput.placeholder = t(state.lang, 'crawl.default').slice(0, 140);
  }
  updateSelectedPlaceLabel();
  syncLdlNowTab();
  customTrack.relabel();
}

function updateSelectedPlaceLabel() {
  const el = $('selected-place');
  if (!el || !state.place) return;
  const detail = [state.place.region, state.place.country].filter(Boolean).join(' · ');
  el.textContent = `${t(state.lang, 'setup.selected')}: ${state.place.name}${detail ? ` — ${detail}` : ''}`;
  el.hidden = false;

  const summary = $('start-summary');
  if (summary) {
    const label = detail ? `${state.place.name} — ${detail}` : state.place.name;
    summary.textContent = `${t(state.lang, 'setup.willShow', { place: label })} `
      + t(state.lang, 'setup.confirmPlace');
  }
}

/* ================================================================== *
 * Setup screen
 * ================================================================== */

/** Group labels for the narrator list, in the current language. */
const VOICE_GROUPS = {
  id: 'tts.groupId',
  en: 'tts.groupEn',
  other: 'tts.groupOther',
};

/**
 * Build the narrator list from whatever the server offers. Every voice is
 * grouped by language family so the common ones stay at the top of a long
 * list; a saved voice that no longer exists falls back to "off" instead of
 * silently narrating with something else.
 */
function populateVoiceSelect() {
  const select = $('tts-select');
  if (!select) return;
  const voices = ttsVoiceList();
  const known = new Set(voices.map((voice) => voice.id));

  if (state.tts !== 'off' && !known.has(state.tts)) {
    state.tts = VOICE_MIGRATION[state.tts] || (state.lang === 'en' ? 'en-US' : 'id');
    if (!known.has(state.tts)) state.tts = 'off';
    saveSettings();
  }

  select.textContent = '';
  voices
    .filter((voice) => voice.id === 'off')
    .forEach((voice) => {
      const option = document.createElement('option');
      option.value = 'off';
      option.textContent = t(state.lang, 'tts.off');
      select.appendChild(option);
    });

  for (const group of ['id', 'en', 'other']) {
    const items = voices.filter((voice) => voice.id !== 'off' && (voice.group || 'other') === group);
    if (!items.length) continue;
    const optgroup = document.createElement('optgroup');
    optgroup.label = t(state.lang, VOICE_GROUPS[group]);
    for (const voice of items) {
      const option = document.createElement('option');
      option.value = voice.id;
      // Never print a dictionary key: built-in voices carry `tts.*`, the rest
      // arrive with their own name.
      option.textContent = voiceLabel(voice, state.lang);
      optgroup.appendChild(option);
    }
    select.appendChild(optgroup);
  }
  select.value = state.tts;
}

function syncControls() {
  document.querySelectorAll('#lang-control button').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.value === state.lang);
  });
  document.querySelectorAll('#unit-control button').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.value === state.units);
  });
  document.querySelectorAll('#visual-control .visual-option').forEach((btn) => {
    const active = btn.dataset.value === state.visual;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });
  $('flavor-select').value = state.flavor;
  updateFlavorPreview();
  $('music-toggle').checked = state.music;
  $('eas-tone-toggle').checked = state.easTone !== false;
  $('loop-toggle').checked = state.loop;
  $('rotation-toggle').checked = state.rotation.enabled;
  renderRotation();
  $('lite-toggle').checked = state.lite;
  $('demo-toggle').checked = state.forceDemo;
  $('alert-toggle').checked = state.forceAlert;
  $('tts-select').value = state.tts;
  $('greeting-input').value = state.greeting;
  $('crawl-input').value = state.crawl;
  if (state.place) {
    $('place-input').value = state.place.name;
    updateSelectedPlaceLabel();
  }
}

/** Toggle lite mode and apply it to the stylesheets + radar. */
function applyLiteMode() {
  applyLiteClass(document, state.lite);
  Radar.setLite(state.lite);
  const toggle = $('lite-toggle');
  if (toggle) toggle.checked = state.lite;
  const durationSelect = $('duration-select');
  if (durationSelect) durationSelect.value = state.duration;
  const ldlSelect = $('ldl-select');
  if (ldlSelect) ldlSelect.value = state.ldl;
}

function setPlace(place) {
  if (!place) return;
  state.place = {
    id: place.id || `place-${Date.now()}`,
    name: place.name || '—',
    region: place.region || '',
    country: place.country || '',
    countryCode: place.countryCode || '',
    lat: Number(place.lat),
    lon: Number(place.lon),
    timezone: place.timezone || '',
    // Estimated from the connection, not the device: worth keeping so the UI can
    // say so instead of presenting a guess as a measurement.
    approximate: place.approximate === true,
    approximateSource: place.approximateSource || (place.approximate ? 'ip' : ''),
  };
  updateSelectedPlaceLabel();
  syncRecorderPlace();
  saveSettings();
}

function renderSuggestions(places, query = '') {
  const list = $('suggestions');
  if (!list) return;
  suggestionsData = places;
  activeSuggestion = -1;
  list.innerHTML = '';
  if (!places.length) {
    const li = document.createElement('li');
    li.className = 'suggestion-empty';
    li.textContent = t(state.lang, 'setup.noResults');
    list.appendChild(li);
    list.hidden = false;
    return;
  }

  // A short header turns the dropdown into an explicit "pick one" list instead
  // of a box where the first hit silently wins.
  const head = document.createElement('li');
  head.className = 'suggestion-head';
  head.setAttribute('aria-hidden', 'true');
  head.textContent = query
    ? t(state.lang, 'setup.results', { count: places.length, query })
    : t(state.lang, 'setup.resultsGeneric', { count: places.length });
  list.appendChild(head);

  places.forEach((place, index) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.dataset.index = String(index);

    const name = document.createElement('span');
    name.className = 'suggestion-name';
    name.textContent = place.name;

    const detail = document.createElement('span');
    detail.className = 'suggestion-detail';
    const parts = [place.region, place.country].filter(Boolean);
    if (place.lat !== undefined) parts.push(`${Number(place.lat).toFixed(2)}, ${Number(place.lon).toFixed(2)}`);
    detail.textContent = parts.join(' · ');

    const chosen = state.place
      && String(place.name).toLowerCase() === String(state.place.name).toLowerCase()
      && Math.abs(Number(place.lat) - Number(state.place.lat)) < 0.2
      && Math.abs(Number(place.lon) - Number(state.place.lon)) < 0.2;
    if (chosen) {
      const badge = document.createElement('span');
      badge.className = 'suggestion-badge';
      badge.textContent = t(state.lang, 'setup.selectedBadge');
      name.appendChild(badge);
      li.classList.add('is-selected');
    }

    li.append(name, detail);
    li.addEventListener('mouseenter', () => setActiveSuggestion(index));
    li.addEventListener('mousedown', (event) => {
      event.preventDefault();
      chooseSuggestion(index);
    });
    list.appendChild(li);
  });
  list.hidden = false;
}

/**
 * Render the always-visible picker used when a query matches several places.
 * Unlike the dropdown this panel is not tied to the input's focus, which is why
 * the "pick one" message used to appear with no list underneath it.
 */
function renderPlaceChoices(places, query = '') {
  const panel = $('place-choices');
  const list = $('place-choices-list');
  if (!panel || !list) return;
  list.innerHTML = '';
  const title = $('place-choices-title');
  if (title) {
    title.textContent = query
      ? t(state.lang, 'setup.results', { count: places.length, query })
      : t(state.lang, 'setup.resultsGeneric', { count: places.length });
  }
  places.forEach((place, index) => {
    const li = document.createElement('li');
    li.dataset.index = String(index);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'place-choice';

    const name = document.createElement('span');
    name.className = 'place-choice-name';
    name.textContent = place.name;

    const detail = document.createElement('span');
    detail.className = 'place-choice-detail';
    const parts = [place.region, place.country].filter(Boolean);
    if (place.lat !== undefined) {
      parts.push(`${Number(place.lat).toFixed(2)}, ${Number(place.lon).toFixed(2)}`);
    }
    detail.textContent = parts.join(' · ');

    button.append(name, detail);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      choosePlace(place);
    });
    li.appendChild(button);
    list.appendChild(li);
  });
  panel.hidden = false;
  if (typeof panel.scrollIntoView === 'function') {
    panel.scrollIntoView({ block: 'nearest' });
  }
}

function hidePlaceChoices() {
  const panel = $('place-choices');
  if (panel) panel.hidden = true;
  const list = $('place-choices-list');
  if (list) list.innerHTML = '';
}

/** Apply a place picked from either list. */
function choosePlace(place) {
  if (!place) return;
  setPlace(place);
  $('place-input').value = place.name;
  $('clear-place').hidden = false;
  hideSuggestions();
  hidePlaceChoices();
  setStatus('');
}

function hideSuggestions() {
  const list = $('suggestions');
  if (list) list.hidden = true;
  activeSuggestion = -1;
  suggestionsData = [];
}

function setActiveSuggestion(index) {
  const list = $('suggestions');
  if (!list) return;
  const items = [...list.querySelectorAll('li[data-index]')];
  items.forEach((item) => item.classList.remove('is-focused'));
  if (index < 0 || index >= items.length) {
    activeSuggestion = -1;
    return;
  }
  activeSuggestion = index;
  items[index].classList.add('is-focused');
  if (typeof items[index].scrollIntoView === 'function') {
    items[index].scrollIntoView({ block: 'nearest' });
  }
}

function chooseSuggestion(index) {
  choosePlace(suggestionsData[index]);
}

/**
 * Enter in the location field: take the highlighted suggestion, the only
 * match, or resolve what was typed into a list the user can pick from.
 */
async function pickFromInput() {
  const typed = $('place-input').value.trim();
  if (activeSuggestion >= 0) {
    chooseSuggestion(activeSuggestion);
    return;
  }
  if (suggestionsData.length === 1) {
    chooseSuggestion(0);
    return;
  }
  if (suggestionsData.length > 1) {
    // Copy first: hideSuggestions() empties suggestionsData.
    const matches = suggestionsData.slice();
    hideSuggestions();
    renderPlaceChoices(matches, typed);
    setStatus(t(state.lang, 'setup.pickLocation'));
    return;
  }
  if (typed.length < 2) {
    setStatus(t(state.lang, 'setup.needMore'), 'error');
    return;
  }
  // Nothing cached yet: search now, then show the outcome as a list.
  setStatus(t(state.lang, 'setup.searching'));
  try {
    const results = await searchPlaces(typed, state.lang);
    if (!results.length) {
      setStatus(t(state.lang, 'setup.noResults'), 'error');
      return;
    }
    if (results.length === 1) {
      choosePlace(results[0]);
      return;
    }
    hideSuggestions();
    renderPlaceChoices(results, typed);
    setStatus(t(state.lang, 'setup.pickLocation'));
  } catch {
    setStatus(t(state.lang, 'setup.searchError'), 'error');
  }
}

async function runSearch(query) {
  const text = String(query || '').trim();
  if (text.length < 2) {
    hideSuggestions();
    return;
  }
  const token = ++searchToken;
  const local = searchLocalPlaces(text);
  if (local.length) renderSuggestions(local, text);

  try {
    const places = await searchPlaces(text, state.lang);
    if (token !== searchToken) return;
    setStatus('');
    if (places.length || !local.length) renderSuggestions(places, text);
  } catch {
    if (token !== searchToken) return;
    if (!local.length) setStatus(t(state.lang, 'setup.searchError'), 'error');
  }
}

/* ================================================================== *
 * Recording
 * ================================================================== */

let recorder = null;
let recordClockTimer = null;

/** Fill the option lists once, then reflect the stored choice. */
function buildRecordOptions() {
  const quality = $('record-quality');
  const fps = $('record-fps');
  const format = $('record-format');
  const limit = $('record-limit');
  if (!quality || !fps || !format || !limit) return;

  quality.textContent = '';
  RECORD_QUALITIES.forEach((item) => {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item.label;
    quality.appendChild(option);
  });

  fps.textContent = '';
  RECORD_FPS_OPTIONS.forEach((value) => {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = `${value} fps`;
    fps.appendChild(option);
  });

  const usable = new Set(
    supportedFormats({
      mode: state.record.mode,
      isSupported: (type) => window.MediaRecorder?.isTypeSupported?.(type) === true,
    }),
  );
  format.textContent = '';
  for (const value of ['auto', 'webm', 'mp4']) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value === 'auto' ? t(state.lang, 'record.fmtAuto') : value.toUpperCase();
    option.disabled = !usable.has(value);
    format.appendChild(option);
  }
  if (!usable.has(state.record.format)) state.record.format = 'auto';

  limit.textContent = '';
  RECORD_LIMITS.forEach((item) => {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item.seconds
      ? t(state.lang, 'record.limitMinutes', { n: Math.round(item.seconds / 60) })
      : t(state.lang, 'record.limitOff');
    limit.appendChild(option);
  });
}

/** Push the stored options into the form and back again. */
function syncRecordForm() {
  const map = {
    'record-quality': state.record.quality,
    'record-fps': String(state.record.fps),
    'record-mode': state.record.mode,
    'record-format': state.record.format,
    'record-limit': state.record.limit,
  };
  for (const [id, value] of Object.entries(map)) {
    const element = $(id);
    if (element) element.value = value;
  }
  const audio = $('record-audio');
  if (audio) audio.checked = state.record.audio;
}

function recordErrorText(code) {
  const raw = String(code || '');
  if (raw === 'unsupported') return t(state.lang, 'record.errUnsupported');
  if (raw === 'no-format') return t(state.lang, 'record.errNoFormat');
  if (raw === 'no-audio') return t(state.lang, 'record.errNoAudio');
  if (raw === 'no-composite') return t(state.lang, 'record.errNoComposite');
  if (raw === 'needs-own-tab') return t(state.lang, 'record.errOwnTab');
  if (raw === 'no-source') return t(state.lang, 'record.errNoSource');
  if (raw === 'insecure') return t(state.lang, 'record.errInsecure');
  if (raw.startsWith('cancelled')) return t(state.lang, 'record.errCancelled');
  if (raw === 'empty') return t(state.lang, 'record.errEmpty');
  return t(state.lang, 'record.errGeneric', { reason: raw || '—' });
}

function updateRecordUi(snapshot = {}) {
  const recording = Boolean(snapshot.recording);
  document.body.classList.toggle('is-recording', recording);
  $('record-status').hidden = !recording;
  const toggle = $('record-toggle');
  toggle.textContent = recording ? t(state.lang, 'record.stop') : t(state.lang, 'record.start');
  $('record-btn-label').textContent = recording
    ? formatDuration(snapshot.elapsedMs || 0)
    : t(state.lang, 'record.open');
  for (const id of ['record-quality', 'record-fps', 'record-mode', 'record-format', 'record-limit', 'record-audio']) {
    const element = $(id);
    if (element) element.disabled = recording;
  }
  if (recording) {
    $('record-clock').textContent = formatDuration(snapshot.elapsedMs || 0);
    $('record-size').textContent = formatBytes(snapshot.bytes || 0);
  }
}

/**
 * Say "this page may not capture" *before* the click.
 *
 * Inside an iframe without `allow="display-capture"` the picker never opens and
 * the call fails immediately; a disabled button with the reason beats a button
 * that appears to do nothing.
 */
function syncRecordNotice() {
  const notice = $('record-notice');
  const toggle = $('record-toggle');
  if (!notice || !toggle) return;
  const blocked = captureBlockedHere(window);
  notice.hidden = !blocked;
  toggle.disabled = blocked;
  toggle.setAttribute('aria-disabled', blocked ? 'true' : 'false');
  // The usual hint ("pick this tab…") is advice for a picker that will never
  // open here; the notice says what actually happens.
  const hint = $('record-hint');
  if (hint) hint.hidden = blocked;
}

function openRecordPanel() {
  const panel = $('record-panel');
  panel.hidden = false;
  $('record-btn').setAttribute('aria-expanded', 'true');
  buildRecordOptions();
  syncRecordForm();
  syncRecordNotice();
}

function closeRecordPanel() {
  $('record-panel').hidden = true;
  $('record-btn').setAttribute('aria-expanded', 'false');
}

function toggleRecordPanel() {
  if ($('record-panel').hidden) openRecordPanel();
  else closeRecordPanel();
}

async function startRecording() {
  if (!recorder) return;
  if (recorder.recording) {
    recorder.stop('manual');
    return;
  }
  try {
    await recorder.start({
      ...state.record,
      frameRect: () => $('render-frame').getBoundingClientRect(),
    });
  } catch (error) {
    const code = (error && error.message) || 'error';
    toast(recordErrorText(code), code === 'needs-own-tab' ? 7200 : 2600);
    // A cancelled picker is not a failure worth leaving the panel open for.
    if (!code.startsWith('cancelled')) openRecordPanel();
  }
}

function initRecording() {
  const button = $('record-btn');
  if (!button) return;
  recorder = new BroadcastRecorder({
    place: state.place?.name || '',
    frameRect: () => $('render-frame').getBoundingClientRect(),
    onState: (snapshot) => updateRecordUi(snapshot),
    onTick: (snapshot) => updateRecordUi(snapshot),
    onSaved: ({ blob, filename }) => {
      downloadBlob(blob, filename);
      toast(t(state.lang, 'record.saved', { file: filename }), 5200);
      closeRecordPanel();
    },
    onError: (code) => toast(recordErrorText(code)),
    env: window,
    now: () => Date.now(),
  });

  if (!recordingSupported(window)) {
    button.hidden = true;
    return;
  }

  button.addEventListener('click', () => {
    if (recorder.recording) {
      recorder.stop('manual');
      return;
    }
    // getDisplayMedia only exists in a secure context; on a plain http origin
    // the picker never opens and the failure looks like a broken button.
    if (!window.isSecureContext) {
      toast(t(state.lang, 'record.errInsecure'), 6500);
      return;
    }
    toggleRecordPanel();
  });
  $('record-toggle').addEventListener('click', startRecording);
  $('record-open-tab')?.addEventListener('click', () => {
    // A top-level tab is allowed to ask; this one is not, and no permission of
    // the viewer's can change that.
    window.open(window.location.href, '_blank', 'noopener');
  });
  $('record-close').addEventListener('click', () => {
    if (recorder.recording) recorder.stop('manual');
    closeRecordPanel();
  });

  for (const id of ['record-quality', 'record-fps', 'record-mode', 'record-format', 'record-limit', 'record-audio']) {
    $(id).addEventListener('change', () => {
      state.record = {
        quality: $('record-quality').value,
        fps: Number($('record-fps').value),
        mode: $('record-mode').value,
        format: $('record-format').value,
        limit: $('record-limit').value,
        audio: $('record-audio').checked,
      };
      saveSettings();
      if (id === 'record-mode') buildRecordOptions();
      syncRecordForm();
    });
  }

  // The clock has to move between 500 ms samples, otherwise the pill looks stuck.
  updateRecordUi({ recording: false });

  recordClockTimer = setInterval(() => {
    if (!recorder || !recorder.recording) return;
    $('record-btn-label').textContent = formatDuration(recorder.elapsedMs);
  }, 250);
  if (recordClockTimer && typeof recordClockTimer.unref === 'function') recordClockTimer.unref();
}

/* ── Studio tools: a still, and a link ──────────────────────────────────── */

/** Save the frame as a PNG, at the size it airs. */
async function saveScreenshot() {
  const button = $('shot-btn');
  if (button.disabled) return;
  button.disabled = true;
  document.body.classList.add('shot-busy');
  try {
    const blob = await captureFrame({ width: 1920, height: 1080 });
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = snapshotName(state.place?.name || '');
    document.body.appendChild(link);
    link.click();
    link.remove();
    // The browser only needs the URL long enough to start the download.
    setTimeout(() => URL.revokeObjectURL(href), 10000);
    toast(t(state.lang, 'studio.saved'));
  } catch (error) {
    // Say what happened plainly: the canvas either drew or it did not.
    toast(t(state.lang, 'studio.failed'), 5200);
  } finally {
    button.disabled = false;
    document.body.classList.remove('shot-busy');
  }
}

/** Copy the current bulletin's link, or show it if the clipboard is closed. */
async function copyShareLink() {
  if (!state.place) {
    toast(t(state.lang, 'studio.noPlace'));
    return;
  }
  const url = shareLink(state, state.place);
  let copied = false;
  try {
    await navigator.clipboard.writeText(url);
    copied = true;
  } catch {
    // Clipboard access needs a secure context and a gesture; a link that can be
    // selected by hand beats a button that only complains.
    copied = await selectText(url);
  }
  toast(t(state.lang, copied ? 'studio.copied' : 'studio.copyTitle'), 5200);
  if (!copied) window.prompt(t(state.lang, 'studio.copyTitle'), url);
}

/** Fallback for a blocked clipboard: offer the link, already selected. */
function selectText(text) {
  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand('copy');
    field.remove();
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

/**
 * Install the service worker so a second visit works offline.
 *
 * Silent by design: a saved app that announces itself with a banner is noise.
 * A new build is a new cache, and the old one is dropped on activate, so an
 * update never needs a manual cache clear.
 */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // `file://` has no origin to scope a worker to.
  if (location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').catch((error) => {
    console.warn('[IntelliStar] offline mode unavailable', error);
  });
}

/* ── Locale rotation ────────────────────────────────────────────────────── */

/**
 * Redraw the ring: one chip per town, the one on air marked, and the way out
 * of each chip. When the ring is full the "add" button says so instead of
 * silently doing nothing — that silence is what made it look broken before.
 */
function renderRotation() {
  const list = $('rotation-list');
  if (!list) return;
  const places = state.rotation.places;
  list.textContent = '';
  if (!places.length) {
    const empty = document.createElement('p');
    empty.className = 'rotation-empty';
    empty.textContent = t(state.lang, 'rotation.empty');
    list.appendChild(empty);
  }
  places.forEach((place, index) => {
    const chip = document.createElement('div');
    chip.className = 'rotation-chip';
    if (place.name === state.place?.name) chip.classList.add('is-current');

    const name = document.createElement('span');
    name.className = 'rotation-chip-name';
    name.textContent = place.name;

    const where = document.createElement('span');
    where.className = 'rotation-chip-where';
    where.textContent = [place.region, place.country].filter(Boolean).join(', ');

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'rotation-remove';
    remove.dataset.index = String(index);
    remove.setAttribute('aria-label', t(state.lang, 'rotation.remove'));
    remove.textContent = '×';

    chip.append(name, where, remove);
    list.appendChild(chip);
  });

  const add = $('rotation-add');
  const full = places.length >= MAX_ROTATION;
  add.disabled = full;
  add.textContent = t(state.lang, full ? 'rotation.full' : 'setup.rotationAdd');

  const next = $('rotation-next');
  if (next) {
    const following = isRotating(state.rotation) ? nextRotationPlace(places, state.place) : null;
    next.hidden = !following;
    next.textContent = following
      ? t(state.lang, 'rotation.next', { place: following.name })
      : '';
  }
  $('rotation-toggle').checked = state.rotation.enabled;
  $('rotation-toggle').disabled = places.length < 2;
}

/** Move the broadcast on to the next town in the ring. */
function advanceRotation() {
  const next = nextRotationPlace(state.rotation.places, state.place);
  if (!next) return null;
  setPlace(next);
  $('place-input').value = next.name;
  updateSelectedPlaceLabel();
  renderRotation();
  saveSettings();
  toast(t(state.lang, 'rotation.toast', { place: next.name }), 4200);
  return next;
}

function initRotation() {
  $('rotation-toggle')?.addEventListener('change', (event) => {
    state.rotation.enabled = event.target.checked;
    saveSettings();
    renderRotation();
    // Turning rotation on mid-run only matters from the next end of the loop.
    if (state.rotation.enabled && isRotating(state.rotation)) {
      toast(t(state.lang, 'rotation.on', { ring: describeRing(state.rotation.places) }), 5200);
    }
  });

  $('rotation-add')?.addEventListener('click', () => {
    if (!state.place) return;
    const result = addRotationPlace(state.rotation.places, state.place);
    if (!result.added) {
      toast(t(state.lang, `rotation.${result.reason || 'full'}`), 4200);
      return;
    }
    state.rotation.places = result.places;
    // Two towns is the smallest ring that can take turns.
    if (result.places.length > 1) state.rotation.enabled = true;
    saveSettings();
    renderRotation();
    toast(t(state.lang, 'rotation.added', { place: state.place.name }), 3600);
  });

  $('rotation-list')?.addEventListener('click', (event) => {
    const button = event.target.closest('.rotation-remove');
    if (!button) return;
    state.rotation.places = removeRotationPlace(state.rotation.places, Number(button.dataset.index));
    if (state.rotation.places.length < 2) state.rotation.enabled = false;
    saveSettings();
    renderRotation();
  });
}

function initStudio() {
  $('shot-btn')?.addEventListener('click', saveScreenshot);
  $('share-btn')?.addEventListener('click', copyShareLink);
}

function initSetupEvents() {
  // A form submit would fire whenever Enter is pressed in any field, which used
  // to start the broadcast with the previously selected city. Starting is now
  // only ever a click on "Mulai".
  $('setup-form').addEventListener('submit', (event) => event.preventDefault());
  // Any first touch anywhere opens the audio context. A scene switched on in
  // OBS, a shared link opened with `?start=1`, a keyboard shortcut — all of them
  // count as a gesture, and the tone needs one to exist before it can sound.
  const unlockOnce = () => {
    attention.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { once: true });
  window.addEventListener('keydown', unlockOnce, { once: true });

  $('start-btn').addEventListener('click', () => {
    // The click that starts the broadcast is the one chance to open the audio
    // context; the attention signal needs it minutes later.
    attention.unlock();
    onStart();
  });

  $('lang-control').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-value]');
    if (!button) return;
    state.lang = normalizeLang(button.dataset.value);
    syncControls();
    refreshI18n();
    populateVoiceSelect();
    updateRecordUi({ recording: Boolean(recorder && recorder.recording) });
    saveSettings();
    const query = $('place-input').value;
    if (query && !$('suggestions').hidden) runSearch(query);
  });

  $('unit-control').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-value]');
    if (!button) return;
    state.units = button.dataset.value === 'imperial' ? 'imperial' : 'metric';
    syncControls();
    saveSettings();
  });

  $('visual-control').addEventListener('click', (event) => {
    const button = event.target.closest('.visual-option[data-value]');
    if (!button) return;
    state.visual = VISUALS.includes(button.dataset.value) ? button.dataset.value : 'classic';
    applyVisual();
    syncControls();
    saveSettings();
  });

  $('flavor-select').addEventListener('change', (event) => {
    state.flavor = event.target.value;
    updateFlavorPreview();
    saveSettings();
  });

  $('duration-select').addEventListener('change', (event) => {
    state.duration = event.target.value;
    saveSettings();
  });

  $('ldl-select').addEventListener('change', (event) => {
    state.ldl = event.target.value;
    applyLdlMode();
    if (stage.active) startLdl();
    saveSettings();
  });

  $('eas-tone-toggle').addEventListener('change', (event) => {
    state.easTone = event.target.checked;
    if (!state.easTone) attention.stop();
    saveSettings();
  });

  $('music-toggle').addEventListener('change', (event) => {
    state.music = event.target.checked;
    saveSettings();
  });

  $('loop-toggle').addEventListener('change', (event) => {
    state.loop = event.target.checked;
    saveSettings();
  });

  $('tts-select').addEventListener('change', (event) => {
    state.tts = event.target.value;
    speech.setVoice(state.tts);
    saveSettings();
  });

  $('lite-toggle').addEventListener('change', (event) => {
    state.lite = event.target.checked;
    applyLiteMode();
    saveSettings();
  });

  // Preview switches take effect on the next broadcast, like the other data
  // settings; say so instead of silently doing nothing during a show.
  $('demo-toggle').addEventListener('change', (event) => {
    state.forceDemo = event.target.checked;
    saveSettings();
    toast(t(state.lang, state.forceDemo ? 'setup.demoOn' : 'setup.demoOff'));
  });

  $('alert-toggle').addEventListener('change', (event) => {
    state.forceAlert = event.target.checked;
    saveSettings();
    applyAlertPreview();
    updateFlavorPreview();
    // A switch that only works "next time" is the bug the user reported: turn it
    // on during a broadcast and the alert page opens the loop immediately.
    if (state.vm && stage.active) runShow();
    toast(t(state.lang, state.forceAlert ? 'setup.alertOn' : 'setup.alertOff'));
  });

  $('greeting-input').addEventListener('input', (event) => {
    state.greeting = event.target.value;
    saveSettings();
  });

  $('crawl-input').addEventListener('input', (event) => {
    state.crawl = event.target.value;
    saveSettings();
  });

  const input = $('place-input');

  input.addEventListener('input', () => {
    hidePlaceChoices();
    $('clear-place').hidden = !input.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runSearch(input.value), 380);
  });

  input.addEventListener('focus', () => {
    if (suggestionsData.length) $('suggestions').hidden = false;
  });

  input.addEventListener('blur', () => {
    setTimeout(hideSuggestions, 160);
  });

  input.addEventListener('keydown', (event) => {
    const items = suggestionsData.length;
    if (event.key === 'ArrowDown' && items) {
      event.preventDefault();
      setActiveSuggestion((activeSuggestion + 1) % items);
    } else if (event.key === 'ArrowUp' && items) {
      event.preventDefault();
      setActiveSuggestion(activeSuggestion <= 0 ? items - 1 : activeSuggestion - 1);
    } else if (event.key === 'Enter') {
      // Enter only ever picks a place. It never starts the broadcast, so a
      // half-typed city can no longer be sent to the screen.
      event.preventDefault();
      pickFromInput();
    } else if (event.key === 'Escape') {
      hideSuggestions();
      hidePlaceChoices();
      setStatus('');
    }
  });

  $('clear-place').addEventListener('click', () => {
    input.value = '';
    $('clear-place').hidden = true;
    hideSuggestions();
    hidePlaceChoices();
    input.focus();
  });

  $('place-choices-close').addEventListener('click', () => {
    hidePlaceChoices();
    setStatus('');
  });

  $('geo-btn').addEventListener('click', onGeolocate);
  $('map-btn').addEventListener('click', onPickOnMap);

  window.addEventListener('keydown', onGlobalKey);
}

/** Why the browser might refuse geolocation even after the user allowed it. */
async function geolocationContext() {
  let inFrame = false;
  try {
    inFrame = window.self !== window.top;
  } catch {
    inFrame = true; // cross-origin parent: we cannot escape the frame
  }
  let permission = 'unknown';
  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      permission = status.state;
    }
  } catch {
    /* Permissions API not available (Safari < 16, Firefox for geolocation) */
  }
  return { inFrame, permission };
}

function showGeolocateHelp(inFrame) {
  const link = $('geo-newtab');
  if (!link) return;
  link.hidden = !inFrame;
  if (inFrame) link.href = window.location.href;
}

/**
 * One geolocation attempt, as a promise that keeps the browser's error.
 *
 * Two attempts are worth making: a browser with no GPS answers a high-accuracy
 * request with a timeout but can still serve a coarse network fix (and the
 * other way round), so the second call uses the opposite provider and a fresh
 * fix instead of a cached one.
 */
function positionOnce(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function positionErrorCode(error) {
  if (error && typeof error.code === 'number') return error.code;
  if (error && error.name === 'TimeoutError') return 3;
  if (error && error.name === 'PermissionDeniedError') return 1;
  return 2;
}

/** Apply a place that came from the connection instead of the device. */
function applyApproximatePlace(place) {
  setPlace(place);
  $('place-input').value = place.name;
  const label = [place.name, place.region].filter(Boolean).join(', ');
  const fromTimeZone = place.approximateSource === 'timezone';
  setStatus(
    t(state.lang, fromTimeZone ? 'setup.geoApproxTz' : 'setup.geoApprox', {
      place: label,
      tz: place.timezone || t(state.lang, 'place.localTime'),
    }),
    fromTimeZone ? 'info' : 'ok',
    { label: t(state.lang, 'setup.map'), onClick: onPickOnMap },
  );
  $('map-btn').classList.add('is-hinted');
}

async function onGeolocate() {
  const button = $('geo-btn');
  if (!navigator.geolocation) {
    setStatus(t(state.lang, 'setup.geoUnsupported'), 'error');
    return;
  }
  // Chrome/Safari refuse the request outright on a plain http origin (a LAN IP
  // address, say) whatever the user answers — reporting that as "denied" blamed
  // the permission for something the address causes.
  if (!window.isSecureContext) {
    setStatus(t(state.lang, 'setup.geoInsecure'), 'error');
    $('map-btn').classList.add('is-hinted');
    return;
  }
  button.classList.add('is-busy');
  setStatus(t(state.lang, 'setup.geoBusy'));

  let position = null;
  let failure = null;
  for (const options of [
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 },
  ]) {
    try {
      position = await positionOnce(options);
      break;
    } catch (error) {
      failure = error;
    }
  }

  if (position) {
    const { latitude, longitude } = position.coords;
    let place;
    try {
      place = await reversePlace(latitude, longitude, state.lang);
    } catch {
      place = {
        id: 'geo',
        name: t(state.lang, 'place.myLocation'),
        region: `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`,
        country: '',
        countryCode: '',
        lat: latitude,
        lon: longitude,
      };
    }
    setPlace(place);
    $('place-input').value = place.name;
    button.classList.remove('is-busy');
    showGeolocateHelp(false);
    setStatus('', 'ok');
    return;
  }

  button.classList.remove('is-busy');
  const { inFrame, permission } = await geolocationContext();
  const code = positionErrorCode(failure);

  if (inFrame) {
    // An iframe without allow="geolocation" reports "denied"; the user did
    // nothing wrong and a network estimate is still useful.
    showGeolocateHelp(true);
  }

  // A real "no" from the user is respected: nobody's position is estimated
  // behind their back. Every other failure is about the device, not consent, so
  // the connection itself can answer.
  const consentMissing = permission === 'denied';
  if (!consentMissing) {
    try {
      const place = await networkPlace(state.lang);
      applyApproximatePlace(place);
      showGeolocateHelp(inFrame);
      return;
    } catch {
      /* Offline, blocked by a proxy, or the service is down: fall through. */
    }
    // Nothing on the network answered — a TLS-inspecting proxy, a captive
    // portal, or simply no internet. The device still knows its own time zone,
    // which pins a longitude and therefore a city: better than a dead end, and
    // it needs no request at all.
    try {
      const place = placeFromTimezone(langTag(state.lang));
      if (place) {
        applyApproximatePlace(place);
        showGeolocateHelp(inFrame);
        return;
      }
    } catch {
      /* No Intl, no Date: fall through to the message. */
    }
  }

  // An allowed site with no position (codes 1, 2 and 3 all arrive here on a
  // machine without a location service) is a device problem, not a consent
  // problem: "could not determine your location, try again" was both wrong and
  // useless, since the two attempts had just failed. Only a real "no" — or a
  // permission that never reached "granted" — is reported as a refusal.
  const key =
    consentMissing || (code === 1 && permission !== 'granted')
      ? 'setup.geoDenied'
      : 'setup.geoBlocked';
  setStatus(t(state.lang, key), 'error', {
    label: t(state.lang, 'setup.map'),
    onClick: onPickOnMap,
  });
  showGeolocateHelp(inFrame);
  // Whatever the reason, the map needs no permission at all — point at it.
  $('map-btn').classList.add('is-hinted');
}

/**
 * Point at the map instead of typing. Works with no permission, no keyboard and
 * no idea where the device is — which is exactly the case geolocation fails in.
 */
async function onPickOnMap() {
  const button = $('map-btn');
  button.classList.add('is-busy');
  let place = null;
  try {
    place = await openMapPicker({
      lat: state.place?.lat,
      lon: state.place?.lon,
      lang: state.lang,
    });
  } catch (error) {
    console.warn('[IntelliStar] map picker failed', error);
    setStatus(t(state.lang, 'setup.mapFailed'), 'error');
  } finally {
    button.classList.remove('is-busy');
  }
  if (!place) return;
  setPlace(place);
  $('place-input').value = place.name;
  $('clear-place').hidden = false;
  hideSuggestions();
  hidePlaceChoices();
  setStatus(t(state.lang, 'setup.mapPicked', { place: place.name }), 'ok');
}

/* ================================================================== *
 * Show bootstrap
 * ================================================================== */

async function onStart(event) {
  event?.preventDefault();
  if (state.starting) return;
  state.starting = true;

  if (!state.place || !Number.isFinite(state.place.lat)) {
    setPlace({ ...QUICK_PLACES[0] });
  }

  const startButton = $('start-btn');
  startButton.disabled = true;
  setStatus(t(state.lang, 'setup.loading'));

  // If the user typed a location but did not pick a suggestion, resolve it now.
  const typed = $('place-input').value.trim();
  if (typed && typed.toLowerCase() !== String(state.place.name).toLowerCase()) {
    try {
      const results = await searchPlaces(typed, state.lang);
      if (!results.length) {
        setStatus(t(state.lang, 'setup.noResults'), 'error');
        startButton.disabled = false;
        state.starting = false;
        return;
      }
      if (results.length > 1) {
        // More than one place matches: open the dedicated picker and wait. The
        // dropdown above is focus-bound, so it would vanish the moment the
        // start button took focus (which is exactly what the user saw).
        hideSuggestions();
        renderPlaceChoices(results, typed);
        setStatus(t(state.lang, 'setup.pickLocation'), 'error');
        startButton.disabled = false;
        state.starting = false;
        return;
      }
      setPlace(results[0]);
      $('place-input').value = results[0].name;
    } catch {
      setStatus(t(state.lang, 'setup.searchError'), 'error');
      startButton.disabled = false;
      state.starting = false;
      return;
    }
  }

  // The AudioContext must be created inside the user gesture.
  if (state.music) {
    try {
      await music.arm();
    } catch {
      /* audio is optional */
    }
  }

  speech.setVoice(state.tts);

  try {
    await loadWeatherData();
  } catch (error) {
    console.error(error);
    setStatus(t(state.lang, 'setup.loadError'), 'error');
    startButton.disabled = false;
    state.starting = false;
    return;
  }

  saveSettings();
  $('setup').classList.add('is-hidden');
  $('setup').setAttribute('aria-hidden', 'true');
  // Once the fade/slide is over the console is removed from the layout
  // entirely. A half-finished transition used to leave a dark sliver of the
  // setup card sitting over the broadcast.
  clearTimeout(setupHideTimer);
  setupHideTimer = setTimeout(() => {
    if ($('setup').classList.contains('is-hidden')) $('setup').hidden = true;
  }, 450);

  if (state.music) {
    music.setEnabled(true);
    // The jingle is ours; when the listener brought their own music it would be
    // the built-in audio they just replaced, so their track starts instead.
    if (!customTrack.active) music.jingle();
    clearTimeout(musicTimer);
    musicTimer = setTimeout(() => {
      if (state.music && $('setup').classList.contains('is-hidden')) music.start();
    }, 4200);
  } else {
    music.setEnabled(false);
  }

  applyViewModel();
  startClock();
  runShow();

  startButton.disabled = false;
  state.starting = false;
  setStatus('');
}

async function loadWeatherData() {
  const place = state.place;
  // The demo switch skips the request entirely: it is the fastest way to see the
  // sample-data state, and on a metered link it costs nothing.
  let raw = state.forceDemo ? null : await fetchForecastRaw(place.lat, place.lon);
  let demo = state.forceDemo;
  if (!raw || !raw.current || !raw.daily) {
    raw = generateDemoForecast(place, { now: new Date() });
    demo = true;
  } else {
    demo = raw.demo === true;
  }
  if (!raw.place) raw.place = { ...place };
  state.demo = demo;
  state.raw = raw;
  state.vmAlt = {};
  state.vm = buildViewModel(raw, { lang: state.lang, units: state.units, place });
  const [alerts, airPayload, regional, lastYear] = await Promise.all([
    fetchAlerts(place.lat, place.lon, place.countryCode || ''),
    fetchAirQuality(place.lat, place.lon),
    loadRegional(place),
    // Best effort: a year-old page is a nice-to-have, never a reason to hold
    // the broadcast on the setup screen.
    loadLastYear(place, demo),
  ]);
  state.lastYear = lastYear;
  // Most serious first: a Tornado Warning outranks a Flood Advisory no matter
  // which source or feed order it arrived in.
  state.realAlerts = sortAlerts(alerts);
  state.alerts = state.forceAlert
    // One clearly labelled sample alert, so the alert pages, the EAS bar and the
    // on-screen banner can be inspected on a day with no warnings anywhere.
    ? [sampleAlert(place, { lang: state.lang })]
    : state.realAlerts;
  state.air = airPayload ? buildAirQuality(airPayload, { lang: state.lang }) : null;
  state.regional = regional;
  if (demo) {
    setStatus(t(state.lang, 'setup.demo'));
  } else {
    setStatus('');
  }
  return state.vm;
}

/**
 * The same day a year ago.
 *
 * In demo mode the year-old page is derived from the sample data instead of the
 * archive, so the page can still be looked at with the network switched off.
 */
async function loadLastYear(place, demo) {
  const date = aYearAgo(new Date());
  if (demo) return buildLastYear(demoArchive(place, date), { lang: state.lang, units: state.units, date });
  const raw = await fetchArchiveRaw(place.lat, place.lon, date);
  if (!raw) return null;
  return buildLastYear(raw, { lang: state.lang, units: state.units, date });
}

/** A plausible year-old day, used only in demo mode. */
function demoArchive(place, date) {
  const seed = Math.abs(Math.round(place.lat * 100) + Math.round(place.lon * 100) + Number(date.slice(0, 4)));
  const high = 27 + (seed % 7);
  const low = high - 6 - (seed % 3);
  const codes = [0, 1, 2, 3, 61, 80];
  return {
    daily: {
      time: [date],
      weather_code: [codes[seed % codes.length]],
      temperature_2m_max: [high],
      temperature_2m_min: [low],
      precipitation_sum: [(seed % 5) * 1.4],
    },
    _source: 'demo',
  };
}

/* ================================================================== *
 * Rendering the view model into the broadcast DOM
 * ================================================================== */

/**
 * Nearby towns for the regional map: OpenStreetMap first, the built-in place
 * list as a fallback, then one Open-Meteo request for all of their conditions.
 */
async function loadRegional(place) {
  try {
    return await buildRegional(place);
  } catch (error) {
    console.warn('[IntelliStar] regional data unavailable', error);
    return null;
  }
}

async function buildRegional(place) {
  const name = String(place.name || '').toLowerCase();
  // The selected city is the centre of the map, so it must not come back as
  // one of its own neighbours (Overpass returns it inside the radius).
  const isCentre = (city) => String(city.name || '').toLowerCase() === name
    || haversineKm(city, place) < 25;
  let cities = (await fetchNearbyCities(place.lat, place.lon, { radiusKm: 350, limit: 8 }))
    .filter((city) => !isCentre(city))
    .slice(0, 6);
  if (!cities.length) {
    cities = nearbyPlaces(place.lat, place.lon, 600, 8).filter((city) => !isCentre(city)).slice(0, 6);
  }
  const forecasts = await fetchMultiPointCurrent([place, ...cities]);
  const model = buildRegionalModel(
    { center: { name: place.name, lat: place.lat, lon: place.lon }, cities },
    { units: state.units, lang: state.lang, forecasts },
  );
  return model.points.length ? model : null;
}

function applyViewModel() {
  const vm = state.vm;
  if (!vm) return;

  applyTranslations(document, state.lang);
  applyScene($('background-image'), vm);

  Regional.setData(state.regional, state.lang);

  Radar.setLocation({
    lat: vm.place.lat,
    lon: vm.place.lon,
    offsetSeconds: vm.offsetSeconds,
    lang: state.lang,
  });

  const placeName = String(vm.place.name || '').toUpperCase();
  $('infobar-location-text').textContent = placeName;
  $('hello-location-text').textContent = `${placeName},`;
  $('greeting-text').textContent = state.greeting || t(state.lang, 'greeting.default');
  $('crawl-text').textContent = buildCrawlText();

  renderCurrent(vm);
  renderForecastPages(vm);
  renderOutlook(vm);
  renderHourly(vm);
  renderLastYear();
  renderAlmanac(vm);
  renderAir();
  renderAlerts();
  updateClock();
  document.title = `${vm.place.name} · IntelliStar`;
  showSourceBadge();
}

function renderCurrent(vm) {
  const c = vm.current;
  $('cc-condition').textContent = c.text;
  $('ccicon').setAttribute('href', `assets/icons/conditions/${c.icon}.svg`);
  $('cc-temperature-text').textContent = '--';
  $('cc-wind').textContent = c.windText;
  $('cc-gusts').textContent = c.gustsText;
  $('cc-feelslike').textContent = c.feels;
  $('cc-dewpoint').textContent = c.dew;
  $('cc-humidity').textContent = '0';
  $('cc-visibility').textContent = '0';
  $('cc-visibility-unit-metric').textContent = t(state.lang, 'unit.km');
  $('cc-visibility-unit-imperial').textContent = t(state.lang, 'unit.miles');
  $('cc-visibility-unit-metric').style.display = c.visibilityUnit === t(state.lang, 'unit.km') ? 'inline' : 'none';
  $('cc-visibility-unit-imperial').style.display = c.visibilityUnit === t(state.lang, 'unit.miles') ? 'inline' : 'none';

  const [whole, fraction] = String(c.pressure.value).split('.');
  $('cc-pressure1').textContent = whole;
  $('cc-pressure-decimal').textContent = '.';
  $('cc-pressure2').textContent = fraction || '';
  $('cc-pressure-decimal').style.display = fraction ? 'inline' : 'none';
  $('cc-pressure2').style.display = fraction ? 'inline' : 'none';
  $('cc-pressure-metric').textContent = c.pressure.unit ? ` ${c.pressure.unit}` : '';
  $('cc-pressuretrend').textContent = c.pressureTrend || '';

  document.querySelectorAll('.cc-vertical-group').forEach((group) => {
    group.style.transform = 'translate3d(0, 80px, 0)';
  });
}

function pageIcon(iconName) {
  const img = document.createElement('img');
  img.src = `assets/icons/conditions/${iconName}.svg`;
  img.alt = '';
  img.style.width = '100%';
  img.style.height = '100%';
  return img;
}

function renderForecastPages(vm) {
  const config = [
    ['today', vm.today],
    ['tonight', vm.tonight],
    ['tomorrow', vm.tomorrow],
    ['tomorrow-night', vm.tomorrowNight],
  ];
  for (const [key, day] of config) {
    $(`${key}-narrative-text`).textContent = day.narrative;
    $(`${key}-forecast-temp`).textContent = day.temp;
    $(`${key}-forecast-precip`).textContent = day.precipText;
    const iconWrap = $(`${key}-forecast-icon`);
    iconWrap.innerHTML = '';
    iconWrap.appendChild(pageIcon(day.icon));
  }
}

function renderOutlook(vm) {
  vm.days.forEach((day, index) => {
    const container = $(`day${index}-container`);
    if (!container) return;
    $(`day${index}-text`).textContent = day.weekday;
    $(`day${index}-high`).textContent = day.max;
    $(`day${index}-low`).textContent = day.min;
    $(`day${index}-condition`).innerHTML = day.conditionLines;
    const iconWrap = $(`day${index}-icon`);
    iconWrap.innerHTML = '';
    iconWrap.appendChild(pageIcon(day.icon));

    const date = new Date(`${day.date}T12:00:00`);
    const weekend = !Number.isNaN(date.getTime()) && (date.getDay() === 0 || date.getDay() === 6);
    container.style.backgroundColor = weekend ? 'transparent' : '';
  });
}

/**
 * The hourly strip: hour, condition icon, temperature, chance of precipitation.
 *
 * The cells are built here rather than written into index.html so the count
 * follows the data (a short forecast still fills the strip with what it has).
 */
function renderHourly(vm) {
  const strip = $('hourly-strip');
  if (!strip) return;
  const cells = Array.isArray(vm.hourly) ? vm.hourly : [];
  strip.textContent = '';
  if (!cells.length) {
    const empty = document.createElement('div');
    empty.className = 'hourly-empty regular-text';
    empty.textContent = t(state.lang, 'hourly.unavailable');
    strip.appendChild(empty);
    return;
  }
  for (const cell of cells) {
    const item = document.createElement('div');
    item.className = 'hourly-cell';

    const hour = document.createElement('div');
    hour.className = 'hourly-hour regular-text';
    hour.textContent = cell.label;

    const icon = document.createElement('div');
    icon.className = 'hourly-icon';
    icon.appendChild(pageIcon(cell.icon));

    const temp = document.createElement('div');
    temp.className = 'hourly-temp regular-text';
    temp.textContent = cell.temp === '--' ? '--' : `${cell.temp}°`;

    const pop = document.createElement('div');
    pop.className = 'hourly-pop';
    const bar = document.createElement('div');
    bar.className = 'hourly-pop-bar';
    const fill = document.createElement('div');
    fill.className = 'hourly-pop-fill';
    // The column grows out of the floor: height, not width.
    fill.style.height = `${cell.pop}%`;
    bar.appendChild(fill);
    const label = document.createElement('div');
    label.className = 'hourly-pop-text';
    label.textContent = `${cell.pop}%`;
    pop.append(bar, label);

    item.append(hour, icon, temp, pop);
    strip.appendChild(item);
  }
}

/**
 * The "A year ago today" page: same date, previous year, high and low.
 *
 * When the archive cannot be reached the page says so in words instead of
 * showing zeros — an empty box would read as "it was 0° last year".
 */
function renderLastYear() {
  const page = $('last-year-page');
  if (!page) return;
  const model = state.lastYear;
  const empty = !model || !model.available;
  page.classList.toggle('last-year-empty', empty);
  $('last-year-date').textContent = model?.label || '—';
  $('last-year-condition').textContent = empty
    ? t(state.lang, 'lastYear.unavailable')
    : model.text;
  $('last-year-high').textContent = empty ? '—' : model.high;
  $('last-year-low').textContent = empty ? '—' : model.low;
  $('last-year-precip').textContent = empty ? '—' : model.precip;
  const icon = $('last-year-icon');
  if (icon) {
    icon.textContent = '';
    if (!empty) icon.appendChild(pageIcon(model.icon));
  }
}

function renderAlmanac(vm) {
  const almanac = vm.almanac || {};
  $('almanac-sunrise').textContent = almanac.sunrise || '—';
  $('almanac-sunset').textContent = almanac.sunset || '—';
  $('almanac-daylight').textContent = almanac.daylight || '—';
  $('almanac-high').textContent = almanac.high || '—';
  $('almanac-low').textContent = almanac.low || '—';
  const uv = almanac.uv || {};
  $('almanac-uv').textContent = Number.isFinite(uv.value)
    ? `${uv.value} · ${uv.label}`
    : (uv.label || '—');
}

function renderAir() {
  const air = state.air;
  const list = $('air-pollutants');
  list.innerHTML = '';

  if (!air || air.aqi === null) {
    $('air-aqi').textContent = '--';
    $('air-category').textContent = t(state.lang, 'air.unavailable');
    $('air-category').style.color = '';
    $('air-primary').textContent = '';
    $('air-scale-dot').style.left = '0%';
    return;
  }

  $('air-aqi').textContent = String(air.aqi);
  $('air-aqi').style.color = air.category.color;
  $('air-category').textContent = air.category.label;
  $('air-category').style.color = air.category.color;

  // Marker position across the six EPA bands (0-300+).
  const ratio = Math.min(1, Math.max(0, air.aqi / 300));
  $('air-scale-dot').style.left = `${(ratio * 100).toFixed(1)}%`;

  $('air-primary').textContent = air.primary
    ? `${t(state.lang, 'air.primary')}: ${air.primary.label} ${air.primary.value} ${t(state.lang, 'unit.ugm3')}`
    : '';

  for (const pollutant of air.pollutants) {
    const item = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = pollutant.label;
    const value = document.createElement('span');
    value.className = 'air-pollutant-value';
    value.textContent = `${pollutant.value} ${t(state.lang, 'unit.ugm3')}`;
    item.append(name, value);
    list.appendChild(item);
  }
}

/**
 * The EAS attention signal before an alert page.
 *
 * Three conditions, and all three matter: the listener has to have left the
 * switch on, the warning has to be a real one (the sample bulletin is loudly
 * labelled as fake — a real tone over it would undo that), and it sounds once
 * per show rather than on every alert page.
 */
function playAttentionSignal() {
  if (state.easTone === false || attentionPlayed) return;
  const alerts = Array.isArray(state.alerts) ? state.alerts : [];
  if (!alerts.length) return;
  attentionPlayed = true;
  // The sample bulletin sounds it too: the whole point of the sample is to
  // hear and see exactly what a real warning does. Silencing it made the
  // preview look broken — a warning page with no tone.
  if (!attention.supported) return;
  if (attention.blocked) {
    // Say why, once. A browser that has not been touched yet will not play,
    // and a silent button is what looks like a bug.
    attention.unlock().then((running) => {
      if (running) return;
      toast(t(state.lang, 'eas.blocked'), 6000);
    });
    return;
  }
  attention.play({ bursts: 2 }).catch(() => {
    /* a device that refuses audio keeps broadcasting silently */
  });
}

/** Label shown for an alert: SAME event name, or the localised GDACS hazard. */
export function alertEventLabel(alert, lang = 'id') {
  if (!alert) return 'Alert';
  if (alert.source === 'GDACS' && alert.eventType) {
    return gdacsEventName(alert.eventType, lang);
  }
  return alert.event || alert.headline || 'Alert';
}

function alertText(alert, { compact = false } = {}) {
  const label = alertEventLabel(alert, state.lang);
  const event = escapeHtml(label);
  const code = eventCode(alert.event);
  const badge = code ? ` <span class="alert-code">${escapeHtml(code)}</span>` : '';
  if (compact) return `<strong>${event}</strong>${badge}`;

  const until = formatAlertTime(alert.ends || alert.expires, state.lang);
  const meta = [];
  if (alert.area) meta.push(t(state.lang, 'alert.forArea', { area: alert.area }));
  if (alert.source) meta.push(t(state.lang, 'alert.source', { source: alert.source }));
  if (until) meta.push(t(state.lang, 'alert.until', { time: until }));
  const metaLine = meta.length
    ? `<span class="alert-meta">${escapeHtml(meta.join(' · '))}</span>`
    : '';
  // Each block gets its own element so the stylesheet can clamp it: alert copy
  // is as long as the issuing office wrote it, and a half-cut line at the panel
  // edge reads as a broken page rather than as a shortened bulletin.
  const headline = alert.headline && label !== alert.headline
    ? `<span class="alert-headline">${escapeHtml(alert.headline)}</span>`
    : '';
  const instruction = alert.instruction
    ? `<span class="alert-instruction">${escapeHtml(
      t(state.lang, 'alert.instruction', {
        text: String(alert.instruction).replace(/\s*\n\s*/g, ' ').slice(0, 400),
      }),
    )}</span>`
    : '';
  const body = alert.description
    ? `<span class="alert-description">${escapeHtml(String(alert.description).replace(/\s*\n\s*/g, ' ').slice(0, 700))}</span>`
    : '';
  return `<strong>${event}</strong>${badge}${metaLine}${headline}${instruction}${body}`;
}

/**
 * The on-screen banner: the location's own CAP/EAS headline, shown while an
 * alert page is on air exactly like a real EAS crawl banner.
 */
export function showAlertBanner() {
  const el = $('alert-message');
  const alert = state.alerts?.[0];
  if (!el) return;
  if (!alert) {
    hideAlertBanner();
    return;
  }
  const label = alertEventLabel(alert, state.lang);
  const code = eventCode(alert.event);
  const parts = [code ? `${code} · ${label}` : label];
  if (alert.area) parts.push(alert.area);
  el.textContent = parts.join('  —  ');
  el.classList.add('shown');
}

function hideAlertBanner() {
  const el = $('alert-message');
  if (el) el.classList.remove('shown');
}

/**
 * Swap the alert list for the preview (or back to the real one) without
 * refetching: the fetched list is kept in `state.realAlerts`.
 */
function applyAlertPreview() {
  state.alerts = state.forceAlert
    ? [sampleAlert(state.place, { lang: state.lang })]
    : (state.realAlerts || []);
  if (state.vm) renderAlerts();
}

export function renderAlerts() {
  const alerts = state.alerts;
  const easBar = $('alert-eas');
  if (!alerts.length) {
    // Never leave the alert page blank: an empty panel reads as a broken box.
    $('single-alert0').innerHTML = `<span class="alert-empty">${escapeHtml(t(state.lang, 'alert.none'))}</span>`;
    ['alert0', 'alert1', 'alert2'].forEach((id) => { $(id).innerHTML = ''; });
    if (easBar) easBar.hidden = true;
    return;
  }
  const top = alerts[0];
  if (easBar) {
    const source = $('alert-eas-source');
    const code = $('alert-eas-code');
    const header = $('alert-eas-header');
    if (source) source.textContent = top.source || 'NWS';
    if (code) {
      const same = eventCode(top.event);
      code.textContent = same
        ? `${same} · ${t(state.lang, 'alert.severity', { level: (top.severity || 'Unknown').toUpperCase() })}`
        : t(state.lang, 'alert.severity', { level: (top.severity || 'Unknown').toUpperCase() });
    }
    if (header) header.textContent = sameHeader(top);
    easBar.hidden = false;
  }
  $('single-alert0').innerHTML = alertText(alerts[0]);
  for (let i = 0; i < 3; i += 1) {
    $(`alert${i}`).innerHTML = alerts[i] ? alertText(alerts[i], { compact: true }) : '';
  }
}

function buildCrawlText() {
  const base = state.crawl || t(state.lang, 'crawl.default');
  const parts = [];
  if (state.alerts.length) {
    parts.push(state.alerts.map((alert) => alert.headline || alert.event).filter(Boolean).join(' · '));
  }
  parts.push(base);
  if (state.demo) {
    parts.push(t(state.lang, 'crawl.demoNotice'));
  }
  return parts.join('   •   ');
}

let demoNoticeShown = false;

function showSourceBadge() {
  const badge = $('source-badge');
  if (!badge) return;
  badge.textContent = t(state.lang, state.demo ? 'run.demoBadge' : 'run.liveBadge');
  // The badge only names the state; the notice says why it is showing and what
  // to do about it. Once per session — the badge stays up for the whole show.
  badge.title = state.demo ? t(state.lang, 'run.demoHint') : '';
  badge.classList.add('is-visible');
  if (!state.demo) {
    setTimeout(() => badge.classList.remove('is-visible'), 8000);
    return;
  }
  if (!demoNoticeShown) {
    demoNoticeShown = true;
    toast(t(state.lang, 'run.demoHint'), 7000);
  }
}

/* ================================================================== *
 * Clock
 * ================================================================== */

function startClock() {
  if (clockTimer) return;
  updateClock();
  clockTimer = setInterval(updateClock, 1000);
}

/**
 * Generation 1 puts the place name, the clock and the temperature in its lower
 * display line (and the place name in the strip under the product title), so
 * those nodes are refreshed together with the clock.
 */
function updateGen1Labels() {
  const name = state.place?.name || state.vm?.place?.name || '';
  const label = name ? String(name).toUpperCase() : '';
  for (const id of ['city-strip-name', 'ldl-city']) {
    const el = $(id);
    if (el && el.textContent !== label) el.textContent = label;
  }
  fitLdlCity();
  const tempEl = $('ldl-temp');
  const temp = state.vm?.current?.temp;
  if (tempEl && temp !== undefined && temp !== null) {
    const text = `${temp}°`;
    if (tempEl.textContent !== text) tempEl.textContent = text;
  }
}

/* Last name/width pair the place-name slot was fitted to. */
let ldlCityFitted = null;

/**
 * The place name in the lower display line has a fixed slot. A long name was
 * simply cut ("PALEMBA..."), which reads as a broken word rather than a name, so
 * the type steps down until the whole name fits — down to a floor where it is
 * still legible next to the "NOW" tab.
 */
function fitLdlCity() {
  const city = $('ldl-city');
  // The bar slides in and out by shrinking to zero width, so a measurement taken
  // mid-transition reads 0 and would shrink the name to the floor. Wait for a
  // real box instead of fitting against nothing.
  if (!city || !city.clientWidth) return;
  const text = city.textContent;
  // Called from the one-second clock tick: only measure when the name or the
  // slot width changed, otherwise this would force a reflow every second.
  if (ldlCityFitted && ldlCityFitted.text === text && ldlCityFitted.width === city.clientWidth) return;
  ldlCityFitted = { text, width: city.clientWidth };
  city.style.fontSize = '';
  if (city.scrollWidth <= city.clientWidth + 1) return;
  const base = parseFloat(getComputedStyle(city).fontSize) || 34;
  let size = base;
  while (size > 20 && city.scrollWidth > city.clientWidth + 1) {
    size -= 1;
    city.style.fontSize = `${size}px`;
  }
}

function updateClock() {
  updateGen1Labels();
  if (!state.vm) return;
  const { text } = localTimeParts(state.vm.offsetSeconds, state.lang);
  const el = $('infobar-time-text');
  if (el) el.textContent = text;
  const ldlTime = $('ldl-time');
  if (ldlTime) ldlTime.textContent = text;
}

function stopClock() {
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = null;
}

/* ================================================================== *
 * Sequence helpers
 * ================================================================== */

function sleep(ms, token) {
  return new Promise((resolve) => {
    const id = setTimeout(() => {
      timers.delete(id);
      resolve(token === runToken);
    }, ms);
    timers.set(id, resolve);
  });
}

function cancelRun() {
  runToken += 1;
  speech.cancel();
  for (const [id, resolve] of timers) {
    clearTimeout(id);
    resolve(false);
  }
  timers.clear();
  Radar.hide();
}

function forceReflow(el) {
  void el.offsetWidth;
}

function buildTimeline(segments) {
  const events = $('timeline-event-container');
  const progress = $('progress-stack');
  const logos = $('logo-stack');
  events.innerHTML = '';
  progress.innerHTML = '';
  logos.innerHTML = '';
  state.logoOrder = [];

  segments.forEach((segment, index) => {
    const item = document.createElement('div');
    item.className = 'regular-text timeline-item';
    item.textContent = t(state.lang, segment.label);
    item.style.transitionDelay = `${index * 120}ms`;
    events.appendChild(item);

    if (index > 0) {
      const bar = document.createElement('div');
      bar.className = 'timeline-bar';
      progress.appendChild(bar);
    }

    if (!state.logoOrder.includes(segment.logo)) {
      const img = new Image();
      img.src = `assets/timeline/${segment.logo}`;
      img.alt = '';
      img.decoding = 'async';
      img.style.width = '85px';
      img.style.height = '85px';
      img.style.marginRight = '20px';
      logos.appendChild(img);
      state.logoOrder.push(segment.logo);
    }
  });
}

function setTimelinePosition(index, segments) {
  // Offsets are exposed as --tx and applied with a transform in the stylesheet.
  $('timeline-event-container').style.setProperty('--tx', `${-280 * index}px`);
  $('progress-stack').style.setProperty('--tx', `${-280 * index}px`);
  const logoIndex = state.logoOrder.indexOf(segments[index].logo);
  $('logo-stack').style.setProperty('--tx', `${-(85 + 20) * Math.max(logoIndex, 0)}px`);
}

function revealTimeline() {
  ['timeline-event-container', 'progressbar-container', 'logo-stack'].forEach((id) => {
    $(id).classList.add('shown');
  });
  document.querySelectorAll('.timeline-item').forEach((item) => {
    item.style.transform = 'translate3d(0, 0, 0)';
  });
}

const PAGE_ENTER_UP = 'translate3d(0, 101%, 0)';
const PAGE_ENTER_RIGHT = 'translate3d(101%, 0, 0)';
const PAGE_HOME = 'translate3d(0, 0, 0)';
const PAGE_EXIT_LEFT = 'translate3d(-101%, 0, 0)';

function preparePage(el, first) {
  if (!el) return;
  // Only one page may be on stage. A throttled background tab can otherwise
  // leave two pages at the origin at once, which is the garbled "two forecasts
  // on top of each other" screen seen after switching tabs.
  document.querySelectorAll('.page-container').forEach((page) => {
    if (page === el) return;
    page.style.transition = 'none';
    page.style.transform = PAGE_ENTER_RIGHT;
  });
  // Belt and braces: the entrance is transform-only, so the resting position
  // must be the panel origin. Any leftover left/top (from a stylesheet or an
  // older cached bundle) would park the page outside #content-frame's
  // overflow and leave the panel visually empty.
  el.style.left = '0px';
  el.style.top = '0px';
  // No transition while the page is teleported off-screen, otherwise the
  // browser animates the jump as well as the entrance.
  el.style.transition = 'none';
  el.style.transform = first ? PAGE_ENTER_UP : PAGE_ENTER_RIGHT;
  forceReflow(el);
  el.style.transition = '';
  requestAnimationFrame(() => {
    el.style.transform = PAGE_HOME;
  });
}

function hidePage(el) {
  if (!el) return;
  el.style.transform = PAGE_EXIT_LEFT;
}

function resetProgress() {
  const bar = $('progressbar');
  bar.classList.remove('progress');
  bar.style.transitionDuration = '0ms';
  // The stylesheet keeps #progressbar at scaleX(0); no width juggling needed.
  bar.style.transform = '';
}

function startProgress(duration) {
  const bar = $('progressbar');
  resetProgress();
  forceReflow(bar);
  bar.style.transitionDuration = `${duration}ms`;
  bar.classList.add('progress');
}

/* ================================================================== *
 * Current conditions animation
 * ================================================================== */

function temperatureColor(celsius) {
  const stops = [
    [-30, [24, 100, 171]],
    [0, [77, 171, 247]],
    [15, [255, 212, 59]],
    [25, [247, 103, 7]],
    [35, [201, 42, 42]],
  ];
  const c = Math.max(-30, Math.min(35, celsius));
  let from = stops[0];
  let to = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i += 1) {
    if (c >= stops[i][0] && c <= stops[i + 1][0]) {
      from = stops[i];
      to = stops[i + 1];
      break;
    }
  }
  const span = to[0] - from[0] || 1;
  const factor = (c - from[0]) / span;
  const rgb = from[1].map((value, i) => Math.round(value + (to[1][i] - value) * factor));
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function animateNumber(el, from, to, duration, token, formatter = (v) => String(v)) {
  if (!el) return;
  const start = performance.now();
  const tick = (now) => {
    if (token !== runToken) return;
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - progress) ** 2;
    const value = from + (to - from) * eased;
    el.textContent = formatter(value);
    if (progress < 1) requestAnimationFrame(tick);
    else el.textContent = formatter(to);
  };
  requestAnimationFrame(tick);
}

function animateCurrent(duration, token) {
  const c = state.vm.current;
  const target = Number(c.temp);
  const groups = document.querySelectorAll('#current-page .cc-vertical-group');
  groups.forEach((group) => {
    if (group.children.length < 2) return; // a one-row group has nothing to reveal
    group.style.transform = 'translate3d(0, 80px, 0)';
  });
  forceReflow($('current-page'));
  requestAnimationFrame(() => {
    groups.forEach((group) => { group.style.transform = 'translate3d(0, 0, 0)'; });
  });

  const visibilityTarget = parseFloat(c.visibility) || 0;
  const formatVisibilityValue = (v) => (visibilityTarget < 3 ? v.toFixed(1) : String(Math.round(v)));

  if (state.lite) {
    // Old GPUs spend the whole segment repainting text and SVG fills; show the
    // final values straight away instead of counting up frame by frame.
    $('cc-temperature-text').textContent = `${Math.round(target)}°`;
    $('cc-humidity').textContent = String(Math.round(Number(c.humidity)));
    $('cc-dewpoint').textContent = String(Math.round(Number(c.dew)));
    $('cc-visibility').textContent = formatVisibilityValue(visibilityTarget);
    $('cc-dial-color').style.fill = temperatureColor(target);
  } else {
    const start = Math.min(target - 15, target < 0 ? target : 0);
    animateNumber($('cc-temperature-text'), start, target, 2400, token, (v) => `${Math.round(v)}°`);

    const dial = $('cc-dial-color');
    const dialStart = performance.now();
    const dialTick = (now) => {
      if (token !== runToken) return;
      const progress = Math.min(1, (now - dialStart) / 2400);
      const eased = 1 - (1 - progress) ** 2;
      const value = start + (target - start) * eased;
      dial.style.fill = temperatureColor(value);
      if (progress < 1) requestAnimationFrame(dialTick);
      else dial.style.fill = temperatureColor(target);
    };
    requestAnimationFrame(dialTick);

    animateNumber($('cc-humidity'), 0, Number(c.humidity), 900, token);
    animateNumber($('cc-dewpoint'), 0, Number(c.dew), 1100, token);
    animateNumber($('cc-visibility'), 0, visibilityTarget, 900, token, formatVisibilityValue);
  }

  // Reveal the second row of values partway through the page.
  const scrollDelay = Math.min(4600, Math.max(3200, duration * 0.45));
  sleep(scrollDelay, token).then((alive) => {
    if (!alive) return;
    groups.forEach((group) => { group.style.transform = 'translate3d(0, -80px, 0)'; });
  });
}

/* ================================================================== *
 * Crawl / chrome
 * ================================================================== */

/* ================================================================== *
 * LDL — the lower display line
 * ================================================================== */

let ldlTimer = null;
let ldlIndex = 0;

/** Rotating observation blocks, two fields at a time, like the real LDL. */
function ldlBlocks(vm) {
  const c = vm?.current;
  if (!c) return [];
  const block = (label, value) => ({ label: t(state.lang, `ldl.${label}`), value });
  return [
    [block('temp', `${c.temp}°`), block('feels', `${c.feels}°`)],
    [block('humidity', `${c.humidity}%`), block('dew', `${c.dew}°`)],
    [block('wind', c.windText), block('gusts', c.gustsText)],
    [block('pressure', `${c.pressure.value} ${c.pressure.unit}`), block('visibility', `${c.visibility} ${c.visibilityUnit}`)],
  ];
}

/** One LDL reading: a small label over a big value, as on the IntelliStar 1 line. */
function ldlField(el, field) {
  const label = document.createElement('span');
  label.className = 'ldl-label';
  // The trailing space keeps the plain-text reading ("Suhu 27°") intact for
  // screen readers; the skins space the two with flex gap.
  label.textContent = `${field.label} `;
  const value = document.createElement('span');
  value.className = 'ldl-value';
  value.textContent = field.value;
  el.replaceChildren(label, value);
}

function renderLdl() {
  const blocks = ldlBlocks(state.vm);
  if (!blocks.length) return;
  const [a, b] = blocks[ldlIndex % blocks.length];
  ldlField($('ldl-a'), a);
  ldlField($('ldl-b'), b);

  // Belt and braces: a very long translation could still overrun the bar, so if
  // the readings do not fit, step the type down instead of letting them clip.
  // Both steps are measured from the full size: measuring while a step is still
  // applied made the class flip back and forth on every rotation.
  const container = $('ldl-container');
  if (!container) return;
  container.classList.remove('ldl-compact', 'ldl-tight');
  if (container.scrollWidth > container.clientWidth + 2) {
    container.classList.add('ldl-compact');
    if (container.scrollWidth > container.clientWidth + 2) {
      container.classList.add('ldl-tight');
    }
  }
}

function startLdl() {
  stopLdl();
  if (state.ldl === 'off' || state.ldl === 'crawl') return;
  ldlIndex = 0;
  renderLdl();
  ldlTimer = setInterval(() => {
    ldlIndex += 1;
    renderLdl();
  }, 4200);
}

function stopLdl() {
  if (ldlTimer) clearInterval(ldlTimer);
  ldlTimer = null;
}

/** Apply the chosen LDL type to the crawler strip. */
function applyLdlMode() {
  const container = $('crawler-container');
  if (!container) return;
  ['ldl-both', 'ldl-obs', 'ldl-crawl', 'ldl-off'].forEach((name) => container.classList.remove(name));
  container.classList.add(`ldl-${state.ldl}`);
  if (state.ldl === 'off') container.classList.add('hidden');
}

function showCrawl() {
  applyLdlMode();
  if (state.ldl === 'off') return;
  const text = $('crawl-text');
  const hasCrawl = Boolean(text && text.textContent.trim());
  if (!hasCrawl && state.ldl === 'crawl') return;
  $('crawler-container').classList.remove('hidden');
  $('crawler-container').classList.add('shown');
  if (hasCrawl) setTimeout(() => startCrawl(), 450);
  startLdl();
}

function startCrawl() {
  const el = $('crawl-text');
  if (!el) return;
  const length = el.textContent.length;
  const casual = state.lang === 'en' ? 10 : 11;
  const fast = state.lang === 'en' ? 20 : 21;
  const screenTime = 45;
  const space = 70;
  let seconds;
  if (length < screenTime * casual - space) seconds = (length + space) / casual;
  else if (length > screenTime * fast) seconds = length / fast;
  else seconds = screenTime;

  // With the LDL block on the right the marquee viewport is narrower than the
  // strip, so start the text just past its edge instead of at a fixed 1250 px
  // (otherwise it spends the first seconds travelling off-screen). The travel
  // distance changes, so the duration is scaled to keep the reading speed.
  const viewport = $('crawl-viewport');
  const startOffset = Math.max(560, Math.round((viewport?.clientWidth || 800) + 24));
  const width = el.scrollWidth || 0;
  const distance = startOffset + width;
  const baseDistance = 1250 + width;
  seconds = width ? seconds * (distance / baseDistance) : seconds;
  el.style.setProperty('--crawl-start', `${startOffset}px`);

  el.classList.remove('animate');
  forceReflow(el);
  el.style.animationDuration = `${Math.max(seconds, 12)}s`;
  el.classList.add('animate');
}

function hideCrawl() {
  stopLdl();
  $('crawler-container').classList.add('hidden');
  $('crawler-container').classList.remove('shown');
  $('crawl-text').classList.remove('animate');
}

function syncRecorderPlace() {
  if (recorder) recorder.setPlace(state.place?.name || '');
}

function showHint() {
  const hint = $('run-hint');
  if (!hint) return;
  hint.textContent = t(state.lang, 'run.hint');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => hint.classList.add('is-visible'), 9000);
  setTimeout(() => hint.classList.remove('is-visible'), 19000);
}

/* ================================================================== *
 * Boot / reset
 * ================================================================== */

function revealGreeting() {
  $('background-image').classList.remove('below-screen');
  $('content-container').classList.add('shown');
  $('infobar-twc-logo').classList.add('shown');
  $('hello-text').classList.add('shown');
  $('hello-location-text').classList.add('shown');
  $('greeting-text').classList.add('shown');
  $('local-logo-container').classList.add('shown');
}

function clearGreeting() {
  $('greeting-text').classList.remove('shown');
  $('local-logo-container').classList.remove('shown');
  $('greeting-text').classList.add('hidden');
  $('hello-text-container').classList.add('hidden');
  $('hello-location-container').classList.add('hidden');
  $('local-logo-container').classList.add('hidden');
}

function revealChrome() {
  $('infobar-local-logo').classList.add('shown');
  $('infobar-location-container').classList.add('shown');
  $('infobar-time-container').classList.add('shown');
  revealTimeline();
}

/** Clear every page offset and transform, back to the off-frame resting state. */
function resetPages() {
  document.querySelectorAll('.page-container').forEach((page) => {
    page.style.transition = '';
    page.style.transform = '';
    page.style.left = '';
    page.style.top = '';
  });
}

function resetStage() {
  stage.active = false;
  stage.pausedIndex = null;
  stopClock();
  hideCrawl();
  stopLdl();
  Regional.reset();
  clearTimeout(hintTimer);
  $('run-hint').classList.remove('is-visible');
  $('source-badge').classList.remove('is-visible');

  resetPages();
  resetScene();
  document.querySelectorAll('.cc-vertical-group').forEach((group) => {
    group.style.transform = '';
  });

  [
    'content-container', 'background-image', 'local-logo-container',
    'hello-text-container', 'hello-location-container', 'greeting-text',
    'infobar-twc-logo', 'infobar-local-logo', 'infobar-location-container',
    'infobar-time-container', 'timeline-event-container', 'progressbar-container',
    'logo-stack', 'crawler-container',
  ].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.classList.remove('shown', 'hidden', 'expand', 'above-screen', 'below-screen');
  });
  $('background-image').classList.add('below-screen');
  $('hello-text').classList.remove('shown', 'hidden');
  $('greeting-text').classList.remove('shown', 'hidden');
  $('timeline-container').style.visibility = '';

  $('timeline-event-container').style.removeProperty('--tx');
  $('progress-stack').style.removeProperty('--tx');
  $('logo-stack').style.removeProperty('--tx');
  $('progress-stack').innerHTML = '';
  $('timeline-event-container').innerHTML = '';
  $('logo-stack').innerHTML = '';
  resetProgress();

  ['outlook-titlebar', 'forecast-container'].forEach((id) => {
    $(id).classList.remove('hidden');
  });
  $('7day-page').style.transform = '';

  hidePlaceChoices();
  $('amazing-text').classList.remove('extend');
  $('amazing-text').textContent = '';
  $('amazing-logo').classList.remove('shown');
  $('amazing-container').classList.remove('hide');
  $('updated-text').classList.remove('extend');
  $('updated-logo').classList.remove('shown');
  $('updated-container').classList.remove('hide');

  $('alert-message').classList.remove('shown');
  Radar.reset();
}

function showSetup() {
  cancelRun();
  clearTimeout(setupHideTimer);
  $('setup').hidden = false;
  document.body.classList.add('setup-open');
  clearTimeout(musicTimer);
  music.stop();
  resetStage();
  state.vm = null;
  $('setup').classList.remove('is-hidden');
  $('setup').setAttribute('aria-hidden', 'false');
  $('start-btn').disabled = false;
  setStatus('');
  updateSelectedPlaceLabel();
}

/* ================================================================== *
 * Broadcast run
 * ================================================================== */

/* ------------------------------------------------------------------ *
 * Narration
 * ------------------------------------------------------------------ */

/**
 * Spoken text may use a different language than the interface (e.g. English
 * voice with the Indonesian UI), so keep a view model per narration language.
 */
function voiceViewModel() {
  const voice = voiceById(state.tts);
  if (!voice.lang) return null;
  if (voice.lang === state.lang || !state.raw) {
    return { vm: state.vm, lang: state.lang };
  }
  const lang = voice.lang;
  if (!state.vmAlt[lang]) {
    state.vmAlt[lang] = buildViewModel(state.raw, { lang, units: state.units, place: state.place });
  }
  return { vm: state.vmAlt[lang], lang };
}

/**
 * Watch the frame rate for a moment while the broadcast runs. If the device is
 * clearly struggling, switch lite mode on by itself — the user should not have
 * to discover a setting to stop the stutter.
 */
function startPerfWatch(token) {
  if (state.lite || typeof requestAnimationFrame !== 'function') return;
  let frames = 0;
  let started = performance.now();
  const tick = (now) => {
    if (token !== runToken) return;
    frames += 1;
    const elapsed = now - started;
    if (elapsed < 1500) {
      requestAnimationFrame(tick);
      return;
    }
    if (document.hidden) return; // a background tab is throttled, not slow
    const fps = (frames * 1000) / elapsed;
    if (fps < 26) {
      state.lite = true;
      applyLiteMode();
      saveSettings();
      toast(t(state.lang, 'perf.autoLite'), 5200);
    }
  };
  requestAnimationFrame(tick);
}

/** Spoken script for one page, or '' when the voice is off. */
function scriptFor(page) {
  if (!speech.enabled) return '';
  const view = voiceViewModel();
  if (!view) return '';
  return narrationFor(page, view.vm, view.lang, {
    alerts: state.alerts,
    almanac: view.vm.almanac,
    air: state.air,
  }) || '';
}

/** Speak a page script; returns the completion promise (or null). */
function narrate(page, script = scriptFor(page)) {
  if (!script) return null;
  return speech.speak(script);
}

/**
 * Page hold time that also fits the narration. Uses the rate the voice actually
 * spoke at last time (`speech.estimate`) instead of a fixed guess, so the bar
 * and the voice stay together even on a slow link.
 */
function speechMs(script) {
  if (!script) return 0;
  return speech.estimate ? speech.estimate(script) : estimateSpeechMs(script);
}

function narrationHold(baseMs, script) {
  const needed = speechMs(script);
  return needed ? narrationHoldMs(baseMs, needed) : baseMs;
}

async function runShow() {
  cancelRun();
  const token = runToken;
  const vm = state.vm;
  if (!vm) return;
  document.body.classList.remove('setup-open');

  let segments = buildSegments(state.flavor, { alerts: state.alerts.length, isDay: vm.isDay });
  // Every page stays in the show even when its data source is unreachable: the
  // radar, regional and air pages each draw their own fallback notice. Filtering
  // them out here made whole sections vanish from the broadcast.
  // The 60/90/120 s dial rescales the whole loop; "auto" keeps the built-in pace.
  segments = fitDuration(segments, state.duration === 'auto' ? null : Number(state.duration));
  state.segments = segments;
  buildTimeline(segments);
  // From here on the stage is live: a hidden tab pauses and resumes it, even
  // if the pause lands in the middle of the greeting.
  stage.active = true;
  stage.index = 0;
  stage.pausedIndex = null;

  // Warm the sky photographs while the greeting is on screen: a page change
  // later on must never sit waiting for a 200 KB download. Lite mode skips it —
  // there the data budget matters more than a smooth crossfade.
  if (!document.documentElement.classList.contains('lite')) preloadScenePhotos();

  revealGreeting();
  let greetingSpeech = null;
  if (speech.enabled) {
    const voice = voiceById(state.tts);
    greetingSpeech = speech.speak(
      greetingFor(voice.lang || state.lang, vm.place.name),
    );
  }
  if (!(await sleep(GREETING_HOLD_MS, token))) return;
  if (greetingSpeech) {
    // Do not talk over the first page.
    await Promise.race([greetingSpeech, sleep(GREETING_GRACE_MS, token)]);
    if (token !== runToken) return;
  }

  clearGreeting();
  if (!(await sleep(250, token))) return;

  revealChrome();
  if (!(await sleep(500, token))) return;
  showCrawl();
  showHint();

  if (!(await sleep(1200, token))) return;

  startPerfWatch(token);

  await playSegments(segments, 0, token);
  if (token !== runToken) return;
  await endShow(token);
}

/** Ask the voice engine to prepare the next page's script. */
function prefetchNarration(segment) {
  if (!segment || !speech.enabled) return;
  const script = scriptFor(segment.page);
  if (script) speech.prefetch(script);
}

/**
 * Play the pages from `startIndex` to the end. Split out of runShow() so a tab
 * that was hidden can resume on the page it was showing.
 */
async function playSegments(segments, startIndex, token) {
  stage.active = true;
  stage.segments = segments;
  // One signal per broadcast, however many alert pages the flavour repeats.
  attentionPlayed = false;
  for (let i = startIndex; i < segments.length; i += 1) {
    if (token !== runToken) return;
    stage.index = i;
    const segment = segments[i];
    const page = $(segment.page);
    // The sky follows the page: a storm outlook does not sit over a clear
    // valley, and "Tonight" is a night frame even at noon.
    applyScene($('background-image'), state.vm, sceneSubjectFor(state.vm, segment.id));
    setTimelinePosition(i, segments);
    const script = scriptFor(segment.page);
    const alertPage = isAlertPage(segment.page);
    // A warning is read out in full before its page leaves the screen.
    const holdMs = alertPage
      ? alertHoldMs(segment.dur, speechMs(script))
      : narrationHold(segment.dur, script);
    preparePage(page, i === 0);
    startProgress(holdMs);
    // The alert banner belongs to the alert pages only.
    if (segment.id === 'singleAlert' || segment.id === 'multipleAlerts') {
      showAlertBanner();
      playAttentionSignal();
    } else {
      hideAlertBanner();
    }

    if (segment.id === 'current') animateCurrent(holdMs, token);
    if (segment.page === 'radar-page') Radar.show('main');
    if (segment.page === 'zoomed-radar-page') Radar.show('zoom');
    if (segment.page === 'regional-page') Regional.show();
    // Warm the next page's narration while this one is on screen, so the voice
    // starts on time instead of waiting for the request.
    prefetchNarration(segments[i + 1]);
    const narration = narrate(segment.page, script);

    if (!(await sleep(holdMs, token))) return;

    if (narration) {
      // Wait for the voice to actually finish. The only escape hatch is a hard
      // cap for a chunk that hangs (Speech also times such a chunk out), so a
      // sentence is never cut off just because the page's clock ran out.
      const cap = alertPage ? ALERT_NARRATION_CAP_MS : NARRATION_HARD_CAP_MS;
      const result = await Promise.race([
        narration,
        sleep(cap, token).then(() => 'timeout'),
      ]);
      if (token !== runToken) return;
      if (result === 'timeout') {
        console.warn('[IntelliStar] narration stalled for 30 s; skipping the rest');
        speech.cancel();
      }
    }

    hidePage(page);
    if (segment.id === 'singleAlert' || segment.id === 'multipleAlerts') hideAlertBanner();
    if (segment.page === 'radar-page' || segment.page === 'zoomed-radar-page') Radar.hide();
    if (segment.page === 'regional-page') Regional.hide();
    if (!(await sleep(650, token))) return;
    resetProgress();
  }
}

/**
 * Rebuild the stage and continue from the page that was interrupted. A hidden
 * tab stops every timer (browsers throttle them to once a minute), so the show
 * is paused instead of racing through several pages on return.
 */
async function resumeShow(index) {
  const segments = stage.segments;
  if (!segments.length) return;
  cancelRun();
  const token = runToken;
  resetPages();
  revealChrome();
  revealTimeline();
  showCrawl();
  if (!(await sleep(400, token))) return;
  if (token !== runToken) return;
  await playSegments(segments, Math.min(Math.max(index, 0), segments.length - 1), token);
  if (token !== runToken) return;
  await endShow(token);
}

function handleVisibility() {
  if (document.hidden) {
    if (!stage.active) return;
    stage.pausedIndex = stage.index;
    cancelRun();
    return;
  }
  if (stage.pausedIndex === null) return;
  const index = stage.pausedIndex;
  stage.pausedIndex = null;
  resumeShow(index);
}

async function endShow(token) {
  stage.active = false;
  speech.cancel();
  hideCrawl();
  ['infobar-twc-logo', 'infobar-local-logo', 'infobar-location-container', 'infobar-time-container'].forEach((id) => {
    $(id).classList.add('hidden');
    $(id).classList.remove('shown');
  });

  if (!(await sleep(350, token))) return;

  // The outlook page leaves the stage before the ending slogan appears, so the
  // watermark and the TWC logo never land on top of the seven day numbers.
  $('outlook-titlebar').classList.add('hidden');
  $('forecast-container').classList.add('hidden');
  hidePage($('7day-page'));
  $('content-container').classList.add('expand');
  $('timeline-container').style.visibility = 'hidden';

  const hasAlerts = state.alerts.length > 0;
  if (hasAlerts) {
    $('updated-text').textContent = t(state.lang, 'ending.updated');
    $('updated-text').classList.add('extend');
    $('updated-logo').classList.add('shown');
    $('updated-container').classList.add('hide');
  } else {
    $('amazing-text').textContent = t(state.lang, 'ending.amazing');
    $('amazing-text').classList.add('extend');
    $('amazing-logo').classList.add('shown');
    $('amazing-container').classList.add('hide');
  }

  if (!(await sleep(5200, token))) return;

  $('background-image').classList.add('above-screen');
  $('content-container').classList.add('above-screen');
  if (!(await sleep(750, token))) return;

  // A rotation is a loop with a different town each time round, so it keeps
  // the show going even with "repeat" switched off — otherwise the ring would
  // never get past its first city.
  const rotating = isRotating(state.rotation);
  if (state.loop || rotating) {
    resetStage();
    if (rotating) advanceRotation();
    try {
      await loadWeatherData();
    } catch {
      showSetup();
      return;
    }
    applyViewModel();
    startClock();
    runShow();
  } else {
    showSetup();
  }
}

/* ================================================================== *
 * Global controls
 * ================================================================== */

function toggleLoop() {
  state.loop = !state.loop;
  $('loop-toggle').checked = state.loop;
  saveSettings();
  toast(t(state.lang, state.loop ? 'run.loopOn' : 'run.loopOff'));
}

function toggleMusic() {
  state.music = !state.music;
  $('music-toggle').checked = state.music;
  saveSettings();
  if (state.music) {
    music.arm().then(() => music.setEnabled(true));
  } else {
    // setEnabled, not stop(): stop() leaves the engine armed, so anything that
    // called start() afterwards brought the sound back while the switch said off.
    music.setEnabled(false);
  }
  // No toast: the switch itself shows the state, and the notice used to land
  // on top of the line that explains the chosen track.
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

function onGlobalKey(event) {
  const target = event.target;
  if (target instanceof HTMLElement && /input|textarea|select/i.test(target.tagName)) return;
  const key = event.key.toLowerCase();
  if (key === 'f') {
    event.preventDefault();
    toggleFullscreen();
  } else if (key === 's') {
    if ($('setup').classList.contains('is-hidden')) {
      event.preventDefault();
      showSetup();
    }
  } else if (key === 'm' && $('setup').classList.contains('is-hidden')) {
    event.preventDefault();
    toggleMusic();
  } else if (key === 'r' && $('setup').classList.contains('is-hidden')) {
    event.preventDefault();
    if (recorder && recorder.recording) recorder.stop('manual');
    else toggleRecordPanel();
  }
}

/* ================================================================== *
 * Canvas scaling
 * ================================================================== */

const BASE_CANVAS = { width: 1920, height: 1080 };

/**
 * Build of this bundle. `style.css` and `gen1.css` carry the same string in a
 * custom property, so a browser that mixes a fresh script with a cached
 * stylesheet can be told apart from a real layout bug: the mismatched sheet is
 * exactly what mangles the Generation 1 frame (scaled but no longer centred),
 * which reads as "the picture is broken".
 */
const BUILD = '1.24.1';

/** Everything that takes part in a broadcast belongs to the scaled canvas. */
const FRAME_CHILDREN = [
  // #gen1-logo is not here on purpose: it belongs to the lower display line, so
  // it scales and clips with the bar instead of being glued to the corner.
  'crawler-container',
  'timeline-container',
  'alert-message',
  'source-badge',
  'run-hint',
];

/**
 * A single misplaced closing tag used to leave the lower third and the
 * timeline outside `#render-frame`. They are not scaled there, so they drifted
 * out of the picture on every visual. The markup is fixed, but a browser can
 * still hold an older cached copy, so put the pieces back where they belong.
 */
function adoptFrameChildren() {
  const frame = $('render-frame');
  if (!frame) return;
  for (const id of FRAME_CHILDREN) {
    const el = $(id);
    if (el && el.parentElement !== frame) frame.appendChild(el);
  }
}
let setupHideTimer = 0;

/** Scale the fixed 1920×1080 broadcast canvas to the viewport. */
function resizeCanvas() {
  const frame = $('render-frame');
  if (!frame) return;
  const width = window.innerWidth || document.documentElement.clientWidth || BASE_CANVAS.width;
  const height = window.innerHeight || document.documentElement.clientHeight || BASE_CANVAS.height;
  const scale = Math.min(width / BASE_CANVAS.width, height / BASE_CANVAS.height) || 1;
  frame.style.transform = `scale(${scale})`;
}

/* ================================================================== *
 * Init
 * ================================================================== */

/** The three on-air skins, in the order the start screen shows them. */
const VISUALS = ['classic', 'xd', 'gen1'];
/* The flavors a share link may pin, matching flavors.js. */
const SHARE_FLAVORS = ['auto', 'full', 'compact', 'storm'];

/**
 * Pick the on-air skin. Both skins share the same DOM and the same animations;
 * `xd.css` is scoped to `body.visual-xd`, so switching is a single class flip
 * and can happen while the broadcast is running.
 */
/**
 * Spell out the pages a flavour contains. A short flavour used to hide the
 * map, regional map, almanac and air pages without saying so, which looked
 * like a broken broadcast.
 */
function updateFlavorPreview() {
  const el = $('flavor-pages');
  if (!el) return;
  const alerts = state.forceAlert ? 1 : (state.realAlerts?.length || 0);
  const segments = buildSegments(state.flavor, { alerts, isDay: true });
  el.textContent = segments.map((segment) => t(state.lang, segment.label)).join(' · ');
}

function applyVisual() {
  const visual = VISUALS.includes(state.visual) ? state.visual : 'classic';
  document.body.classList.toggle('visual-xd', visual === 'xd');
  document.body.classList.toggle('visual-gen1', visual === 'gen1');
  document.body.dataset.visual = visual;
  syncLdlNowTab();
}

/**
 * Compare the build in this script with the build each stylesheet declares.
 * A mismatch is reported on screen with a reload button; silently rendering a
 * half-old page is how the user ended up reporting a broken Generation 1.
 */
function checkAssetBuild() {
  const root = getComputedStyle(document.documentElement).getPropertyValue('--build').trim();
  const gen1 = getComputedStyle(document.body).getPropertyValue('--build-gen1').trim();
  const stale = [root, gen1].filter((value) => value && value !== BUILD);
  if (!stale.length) {
    document.getElementById('build-mismatch')?.remove();
    return;
  }
  if (document.getElementById('build-mismatch')) return;
  const bar = document.createElement('div');
  bar.id = 'build-mismatch';
  bar.setAttribute('role', 'alert');
  const text = document.createElement('span');
  text.textContent = t(state.lang, 'build.mismatch', { app: BUILD, css: stale[0] });
  const again = document.createElement('button');
  again.type = 'button';
  again.textContent = t(state.lang, 'build.reload');
  again.addEventListener('click', () => location.reload());
  bar.append(text, again);
  document.body.appendChild(bar);
}

function init() {
  adoptFrameChildren();
  loadSettings();
  applyVisual();
  resizeCanvas();
  // Frames that are not laid out yet report 0×0: measure again on the next
  // frame, after fonts settle, and whenever the visual viewport changes (mobile
  // browser bars). Without this the 1920×1080 canvas stayed unscaled and the
  // broadcast was cropped to its top-left corner.
  requestAnimationFrame(resizeCanvas);
  setTimeout(resizeCanvas, 250);
  if (document.fonts?.ready) document.fonts.ready.then(resizeCanvas).catch(() => {});
  window.addEventListener('load', resizeCanvas);
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('orientationchange', resizeCanvas);
  window.visualViewport?.addEventListener('resize', resizeCanvas);
  syncControls();
  applyLiteMode();
  refreshI18n();
  checkAssetBuild();
  initSetupEvents();
  initRecording();
  // A track kept from the last visit is restored before anything starts, so
  // the console tells the truth about what will play.
  customTrack.restore().catch(() => {});
  // The voice list lives on the server (Edge neural voices come and go). The
  // bundled catalogue paints first; this call then replaces it with whatever
  // the server says, or leaves it alone on a static host.
  loadVoices().then(() => {
    populateVoiceSelect();
    speech.setVoice(state.tts);
  });

  // The plain script in index.html raises a banner if this never runs. If it ran
  // after all (a browser that does allow modules from a file:// page), take the
  // banner back down: the warning must never outlive the problem.
  if (window.__intellistarBootGuard) {
    window.__intellistarBootGuard.ok = true;
    document.getElementById('boot-warning')?.remove();
  }

  window.IntelliStar = {
    applyVisual: () => { applyVisual(); checkAssetBuild(); },
    renderLdl,
    updateClock,
    toggleLoop,
    toggleMusic,
    showSetup,
    fullscreen: toggleFullscreen,
    // Music introspection, for tests and for the curious: which source the
    // engine is on, and whether it is running.
    musicState: () => ({
      track: Boolean(music.trackUrl),
      source: music.trackUrl ? 'custom' : 'generated',
      playing: music.playing,
      enabled: music.enabled,
      audio: music.audio ? music.audio.getAttribute('src') : null,
    }),
    state,
  };

  // Deep links: ?place=Palembang or ?lat=-2.99&lon=104.75&name=Palembang
  const params = new URLSearchParams(location.search);

  // Overlay mode, for a streamer's Browser Source: `?bg=transparent&chrome=0`
  // (or the shorthand `?overlay=1`). The page then paints nothing where there
  // is nothing to say, and every control steps out of the way.
  const overlayRequested = params.get('overlay') === '1';
  const transparentBg = overlayRequested || params.get('bg') === 'transparent';
  const chromeOff = overlayRequested || params.get('chrome') === '0';
  if (transparentBg) document.body.classList.add('overlay-bg');
  if (chromeOff) document.body.classList.add('overlay-chrome-off');
  // ?visual=gen1 lets a stream pick the skin it broadcasts.
  const requestedVisual = params.get('visual');
  if (requestedVisual && VISUALS.includes(requestedVisual)) {
    state.visual = requestedVisual;
    applyVisual();
    syncControls();
    saveSettings();
  }
  // A share link pins the whole setup, not just the place: language, units,
  // skin, length, voice and switches all come back the way they were sent.
  const shared = fromQuery(location.search);
  const sharedOptions = shared.options || {};
  if (LANGS.includes(sharedOptions.lang)) state.lang = sharedOptions.lang;
  if (['metric', 'imperial'].includes(sharedOptions.units)) state.units = sharedOptions.units;
  if (VISUALS.includes(sharedOptions.visual)) state.visual = sharedOptions.visual;
  if (SHARE_FLAVORS.includes(sharedOptions.flavor)) state.flavor = sharedOptions.flavor;
  if (sharedOptions.duration) state.duration = String(sharedOptions.duration);
  if (sharedOptions.tts) state.tts = sharedOptions.tts;
  if (sharedOptions.music !== undefined) state.music = sharedOptions.music;
  if (sharedOptions.forceDemo !== undefined) state.forceDemo = sharedOptions.forceDemo;
  if (sharedOptions.forceAlert !== undefined) state.forceAlert = sharedOptions.forceAlert;
  if (Object.keys(sharedOptions).length) {
    applyVisual();
    syncControls();
    refreshI18n();
    saveSettings();
  }

  const lat = params.has('lat') ? Number(params.get('lat')) : NaN;
  const lon = params.has('lon') ? Number(params.get('lon')) : NaN;
  if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    setPlace({
      name: params.get('name') || `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
      lat,
      lon,
      region: params.get('region') || '',
      country: params.get('country') || '',
      countryCode: params.get('countryCode') || '',
    });
    syncControls();
  } else if (params.get('place')) {
    const query = params.get('place');
    $('place-input').value = query;
    runSearch(query).then(() => {
      if (suggestionsData.length) {
        setPlace(suggestionsData[0]);
        $('place-input').value = suggestionsData[0].name;
        hideSuggestions();
      }
    });
  }

  initStudio();
  initRotation();
  registerServiceWorker();

  document.addEventListener('visibilitychange', handleVisibility);

  // `?start=1` comes from share links; an overlay has no screen to click on at
  // all, so hiding the chrome starts the broadcast too.
  if (params.get('autostart') === '1' || params.get('start') === '1' || chromeOff) {
    // Still requires a gesture for audio, but starts the search/forecast flow.
    setTimeout(() => $('start-btn').click(), 600);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
