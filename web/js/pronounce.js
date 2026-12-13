/**
 * pronounce.js — how a place name should be spelled *for the voice*.
 *
 * The screen keeps the real name; only the text handed to the speech engine is
 * respelled. An English voice handed "Palembang" reads it with English vowel
 * rules — `e` before `mb` turns into /ɪ/, so it says "Pelimbang". Indonesian
 * spelling is almost phonetic, so the fix is to write the sounds the way the
 * target language expects them: "Pah-lem-bahng".
 *
 * The respelling is **only** applied to Indonesian places. A city abroad is
 * already spelled for its own language, and an English voice saying "New York"
 * needs no help. `countryCode` (or the country name) decides; without either,
 * the name is passed through untouched rather than guessed at.
 *
 * Voices that read Indonesian orthography the way it is written — Indonesian,
 * Malay, Javanese, Sundanese — get the plain name.
 */

/** Vowels the Indonesian orthography uses. */
const VOWELS = new Set(['a', 'i', 'u', 'e', 'o']);

/** Consonant clusters that can start a syllable in Indonesian (prah, blok, …). */
const ONSETS = new Set([
  'br', 'bl', 'pr', 'pl', 'tr', 'dr', 'kr', 'kl', 'gr', 'gl',
  'fr', 'fl', 'st', 'sp', 'sk', 'sl', 'sm', 'sn', 'sw', 'dw', 'tw', 'kw', 'gw',
]);

/** Languages that already read `a i u e o` and most consonants correctly. */
const KEEP = new Set(['id', 'ms', 'jv', 'su', 'min', 'bug', 'ban', 'ace']);

/** Base language of a tag: `pt-BR` → `pt`, `en_US` → `en`. */
export function baseLang(lang) {
  return String(lang || '').toLowerCase().split(/[-_]/)[0];
}

/**
 * Split one word into consonant/vowel segments, keeping Indonesian digraphs
 * whole (`ng`, `ny`, `sy`, `kh`). `ngg` becomes `ng` + `g` so the two sounds can
 * land in different syllables ("Behng-koo-loo", not "Beh-ngkoo-loo").
 */
export function segments(word) {
  const low = String(word || '').toLowerCase();
  const out = [];
  let i = 0;
  while (i < low.length) {
    const three = low.slice(i, i + 3);
    const two = low.slice(i, i + 2);
    if (three === 'ngg') {
      out.push({ c: 'ng' }, { c: 'g' });
      i += 3;
      continue;
    }
    if (two === 'ng' || two === 'ny' || two === 'sy' || two === 'kh') {
      out.push({ c: two });
      i += 2;
      continue;
    }
    const ch = low[i];
    if (VOWELS.has(ch)) {
      // Word-final diphthongs keep their Indonesian sound: "Lubuklinggau" ends
      // in /au/, not in two separate vowels.
      const pair = low.slice(i, i + 2);
      if ((pair === 'au' || pair === 'ai') && i + 2 === low.length) {
        out.push({ v: pair });
        i += 2;
        continue;
      }
      out.push({ v: ch });
      i += 1;
      continue;
    }
    // A doubled consonant is one sound ("Makassar" is not "mak-ass-sar").
    if (ch === low[i + 1] && !VOWELS.has(ch)) {
      out.push({ c: ch });
      i += 2;
      continue;
    }
    if (ch === 'x') {
      out.push({ c: 'k' }, { c: 's' });
      i += 1;
      continue;
    }
    if (ch === 'q') {
      out.push({ c: 'k' });
      i += low[i + 1] === 'u' ? 2 : 1;
      continue;
    }
    out.push({ c: ch });
    i += 1;
  }
  return out;
}

/**
 * How a run of consonants between two vowels is shared out.
 *
 * A cluster only starts a syllable when it actually began the word — Indonesian
 * allows `pr` in "Prabumulih" but "Lubuklinggau" is lu-buk-ling-gau, so the `kl`
 * in the middle closes the syllable before it and opens the next one alone.
 */
function splitCluster(cons, initial) {
  if (cons.length <= 1) return [[], cons];
  const pair = cons.map((seg) => seg.c).join('');
  if (initial && cons.length === 2 && ONSETS.has(pair)) return [[], cons];
  return [cons.slice(0, -1), cons.slice(-1)];
}

/** One word → syllables, each a list of segments. */
export function syllables(word) {
  const segs = segments(word);
  const out = [];
  let i = 0;
  let pending = [];
  let initial = true;
  while (i < segs.length && !segs[i].v) pending.push(segs[i++]);
  while (i < segs.length) {
    const vowel = segs[i++];
    const cons = [];
    while (i < segs.length && !segs[i].v) cons.push(segs[i++]);
    let coda = cons;
    let next = [];
    if (i < segs.length) {
      const split = splitCluster(cons, initial);
      coda = split[0];
      next = split[1];
    }
    out.push([...pending, vowel, ...coda]);
    pending = next;
    initial = false;
  }
  if (pending.length) out.push(pending);
  return out.filter((syl) => syl.length);
}

/* ------------------------------------------------------------------ *
 * English
 * ------------------------------------------------------------------ */

const EN_VOWEL = {
  a: 'ah', i: 'ee', u: 'oo', e: 'eh', o: 'oh', au: 'ow', ai: 'eye',
};
const EN_CONS = {
  c: 'ch', j: 'j', y: 'y', ny: 'ny', sy: 'sh', kh: 'k', ng: 'ng', v: 'v',
};

function enSyllable(syl, last) {
  return syl.map((seg, index) => {
    if (seg.v) return EN_VOWEL[seg.v] || seg.v;
    // English has no /h/ at the end of a syllable; "Tanah" would come out as
    // "Tah-nahh", so the final one is simply left out.
    if (seg.c === 'h' && index === syl.length - 1) return last ? '' : 'h';
    return EN_CONS[seg.c] ?? seg.c;
  }).join('');
}

/**
 * Names English already knows by another spelling. Everything else is derived
 * from the rules above.
 */
const EN_NAMES = {
  yogyakarta: 'Jog-jah-kar-tah',
  jogjakarta: 'Jog-jah-kar-tah',
};

/** English: digraph vowels and hyphenated syllables ("Pah-lem-bahng"). */
export function toEnglish(word) {
  let text = String(word || '');
  if (!text) return '';
  // A word that starts with /ŋ/ has no English spelling; "Ung-" is the closest
  // an English voice can be given ("Ngawi" → "Ung-ah-wee").
  const known = EN_NAMES[text.toLowerCase()];
  if (known) return known;
  const initialNg = /^ng/i.test(text);
  if (initialNg) text = text.slice(2);
  const syls = syllables(text);
  const parts = syls.map((syl, index) => enSyllable(syl, index === syls.length - 1));
  const joined = parts.join('-');
  const said = initialNg ? (parts.length ? `Ung-${joined}` : 'Ung') : joined;
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/* ------------------------------------------------------------------ *
 * Other Latin-script voices
 * ------------------------------------------------------------------ */

/**
 * Per language: how the few graphemes that language reads differently from
 * Indonesian are rewritten. Vowels are left alone — outside English they are
 * already pure — so this only touches consonants that would otherwise be
 * mispronounced.
 */
const LATIN_CONS = {
  es: { c: 'ch', j: 'y', y: 'y', ny: 'ñ', sy: 'sh', kh: 'j', h: '', z: 's' },
  pt: { c: 'tch', j: 'j', ny: 'nh', sy: 'ch', h: '', z: 's', y: 'i' },
  de: { c: 'tsch', j: 'dsch', ny: 'nj', sy: 'sch', kh: 'ch', y: 'j', z: 'ts', v: 'w' },
  it: { c: 'c', j: 'gi', ny: 'gn', sy: 'sc', h: '', y: 'i', z: 'dz' },
  fr: { c: 'tch', j: 'dj', sy: 'ch', h: '', y: 'y', z: 'z' },
  nl: { c: 'k', j: 'dj', sy: 'sj', y: 'j', z: 'z', v: 'v' },
  tr: { c: 'ç', j: 'j', sy: 'ş', y: 'y', kh: 'h' },
  pl: { c: 'cz', j: 'dż', sy: 'sz', y: 'y', z: 'z' },
  cs: { c: 'č', j: 'dž', sy: 'š', y: 'j', z: 'z' },
  sk: { c: 'č', j: 'dž', sy: 'š', y: 'j', z: 'z' },
  ro: { c: 'ci', j: 'gi', sy: 'ș', y: 'i', z: 'z' },
  hu: { c: 'c', j: 'dzs', sy: 's', y: 'j', z: 'z' },
  fi: { c: 'k', j: 'j', sy: 's', y: 'y', z: 'ts' },
  sv: { c: 'k', j: 'j', sy: 'sj', y: 'j', z: 's' },
  da: { c: 'k', j: 'j', sy: 'sj', y: 'j', z: 's' },
  nb: { c: 'k', j: 'j', sy: 'sj', y: 'j', z: 's' },
  no: { c: 'k', j: 'j', sy: 'sj', y: 'j', z: 's' },
  hr: { c: 'č', j: 'dž', sy: 'š', y: 'j', z: 'z' },
  sl: { c: 'č', j: 'dž', sy: 'š', y: 'j', z: 'z' },
  lt: { c: 'č', j: 'dž', sy: 'š', y: 'j', z: 'z' },
  lv: { c: 'č', j: 'dž', sy: 'š', y: 'j', z: 'z' },
  et: { c: 'ts', j: 'dž', sy: 'š', y: 'j', z: 'z' },
};

function latinWord(word, table) {
  return segments(word).map((seg) => {
    if (seg.v) return seg.v;
    return Object.prototype.hasOwnProperty.call(table, seg.c) ? table[seg.c] : seg.c;
  }).join('').replace(/''+/g, '');
}

/* ------------------------------------------------------------------ *
 * Public
 * ------------------------------------------------------------------ */

/** Is this an Indonesian place? Silence means "leave it alone". */
export function isIndonesian(place) {
  if (!place) return false;
  const code = String(place.countryCode || '').toUpperCase();
  if (code) return code === 'ID';
  const country = String(place.country || '').toLowerCase();
  if (country) return country === 'indonesia';
  return false;
}

/** One word, in the target language's spelling. */
export function spokenWord(word, lang) {
  const text = String(word || '');
  if (!text.trim()) return text;
  const base = baseLang(lang);
  if (!base || KEEP.has(base)) return text;
  // A Roman numeral is part of the name, not a word to respell: "Ilir Timur I"
  // must not come out as "… Tee-moor Ee".
  if (/^[IVXLC]+$/.test(text) || text.length === 1) return text;
  if (!/^[a-zà-ÿ'’-]+$/i.test(text)) return text;
  if (base === 'en') {
    const said = toEnglish(text);
    return said.charAt(0).toUpperCase() + said.slice(1);
  }
  const table = LATIN_CONS[base];
  if (!table) return text;
  const said = latinWord(text, table);
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/**
 * The place name as the voice should say it.
 *
 * @param {string|object} place  `{ name, countryCode }` or a plain name
 * @param {string} lang          voice language (`en`, `pt-BR`, …)
 */
export function spokenPlace(place, lang) {
  const name = typeof place === 'string' ? place : String(place?.name || '');
  if (!name) return '';
  const known = typeof place === 'string' ? null : place;
  if (!isIndonesian(known)) return name;
  // Split on anything that is not a letter, so "Palembang, Sumatera Selatan"
  // keeps its comma and spacing while each word is respelled.
  return name
    .split(/([^\p{L}\p{M}]+)/u)
    .map((chunk) => (/^[^.\p{L}]/u.test(chunk) || !chunk ? chunk : spokenWord(chunk, lang)))
    .join('')
    .trim();
}
