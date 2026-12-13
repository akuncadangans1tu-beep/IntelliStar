/**
 * pronounce.test.mjs — the voice gets a spelling it can actually say.
 *
 * The bug behind these tests: an English voice handed "Palembang" applied
 * English vowel rules and said "Pelimbang". The respelling is Indonesian-only,
 * so a city abroad must come through untouched.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  baseLang,
  isIndonesian,
  segments,
  syllables,
  spokenPlace,
  spokenWord,
  toEnglish,
} from '../js/pronounce.js';

const ID = (name) => ({ name, countryCode: 'ID' });

test('the base of a tag is used, not the whole tag', () => {
  assert.equal(baseLang('pt-BR'), 'pt');
  assert.equal(baseLang('en_US'), 'en');
  assert.equal(baseLang(''), '');
  assert.equal(baseLang(undefined), '');
});

test('Indonesian digraphs stay one sound, ngg splits', () => {
  assert.deepEqual(segments('ng').map((s) => s.c), ['ng']);
  assert.deepEqual(segments('ny').map((s) => s.c), ['ny']);
  assert.deepEqual(segments('sy').map((s) => s.c), ['sy']);
  assert.deepEqual(segments('kh').map((s) => s.c), ['kh']);
  assert.deepEqual(segments('ngg').map((s) => s.c), ['ng', 'g']);
  assert.deepEqual(segments('q').map((s) => s.c), ['k']);
  assert.deepEqual(segments('x').map((s) => s.c), ['k', 's']);
});

test('a doubled consonant is one sound', () => {
  assert.deepEqual(segments('ss').map((s) => s.c), ['s']);
  assert.equal(toEnglish('Makassar'), 'Mah-kah-sahr');
});

test('a cluster only opens a syllable at the start of a word', () => {
  // Prabumulih starts with `pr`, so the cluster stays together…
  assert.deepEqual(syllables('pra').length, 1);
  // …while the `kl` inside Lubuklinggau closes the syllable before it.
  assert.equal(toEnglish('Lubuklinggau'), 'Loo-book-leeng-gow');
  assert.equal(toEnglish('Prabumulih'), 'Prah-boo-moo-lee');
});

test('English vowels are spelled out so they are not mangled', () => {
  // The reported bug: "Palembang" was read as "Pelimbang".
  assert.equal(toEnglish('Palembang'), 'Pah-lehm-bahng');
  assert.equal(toEnglish('Bandung'), 'Bahn-doong');
  assert.equal(toEnglish('Surabaya'), 'Soo-rah-bah-yah');
  assert.equal(toEnglish('Cimahi'), 'Chee-mah-hee');
  assert.equal(toEnglish('Jakarta'), 'Jah-kahr-tah');
});

test('English has no /h/ at the end of a syllable', () => {
  assert.equal(toEnglish('Tanah'), 'Tah-nah');
  assert.equal(toEnglish('Prabumulih'), 'Prah-boo-moo-lee');
  // …but a medial one stays.
  assert.equal(toEnglish('Cimahi'), 'Chee-mah-hee');
});

test('an initial /ŋ/ is given an English-spellable start', () => {
  assert.equal(toEnglish('Ngawi'), 'Ung-ah-wee');
});

test('names English already knows keep their usual spelling', () => {
  assert.equal(toEnglish('Yogyakarta'), 'Jog-jah-kar-tah');
});

test('place names are only respelled for Indonesian places', () => {
  assert.equal(spokenPlace(ID('Palembang'), 'en'), 'Pah-lehm-bahng');
  assert.equal(spokenPlace({ name: 'New York', countryCode: 'US' }, 'en'), 'New York');
  // No country at all → leave it alone rather than guess.
  assert.equal(spokenPlace({ name: 'Palembang' }, 'en'), 'Palembang');
  assert.equal(spokenPlace('Palembang', 'en'), 'Palembang');
  assert.equal(spokenPlace(null, 'en'), '');
});

test('the country name works when the code is missing', () => {
  assert.equal(spokenPlace({ name: 'Palembang', country: 'Indonesia' }, 'en'), 'Pah-lehm-bahng');
  assert.equal(isIndonesian({ country: 'Indonesia' }), true);
  assert.equal(isIndonesian({ country: 'Malaysia' }), false);
  assert.equal(isIndonesian(null), false);
});

test('voices that read Indonesian spelling get the plain name', () => {
  for (const lang of ['id', 'ms', 'jv-ID', 'su-ID']) {
    assert.equal(spokenPlace(ID('Palembang'), lang), 'Palembang', lang);
  }
});

test('other Latin-script voices only get the graphemes they misread', () => {
  assert.equal(spokenPlace(ID('Cimahi'), 'de'), 'Tschimahi');
  assert.equal(spokenPlace(ID('Jambi'), 'es'), 'Yambi');
  assert.equal(spokenPlace(ID('Cimahi'), 'es'), 'Chimai');
  assert.equal(spokenPlace(ID('Palembang'), 'pt-BR'), 'Palembang');
  assert.equal(spokenPlace(ID('Cirebon'), 'it'), 'Cirebon');
});

test('voices that do not use Latin script are left undisturbed', () => {
  for (const lang of ['ja', 'ko', 'zh', 'ru', 'ar', 'hi', 'th', 'vi']) {
    assert.equal(spokenPlace(ID('Palembang'), lang), 'Palembang', lang);
  }
});

test('multi-word names keep their spaces', () => {
  assert.equal(spokenPlace(ID('Bandar Lampung'), 'en'), 'Bahn-dahr Lahm-poong');
  assert.equal(spokenPlace(ID('Tanah Abang'), 'en'), 'Tah-nah Ah-bahng');
  assert.equal(spokenPlace(ID('  Palembang  '), 'en'), 'Pah-lehm-bahng');
});

test('numbers and punctuation survive inside a name', () => {
  assert.equal(spokenPlace(ID('Ilir Timur I'), 'en'), 'Ee-leer Tee-moor I');
  assert.equal(spokenWord('3', 'en'), '3');
});

test('an empty name stays empty', () => {
  assert.equal(spokenPlace({ name: '', countryCode: 'ID' }, 'en'), '');
  assert.equal(spokenWord('', 'en'), '');
});

test('a comma-separated name is respelled word by word', () => {
  assert.equal(
    spokenPlace(ID('Palembang, Sumatera Selatan'), 'en'),
    'Pah-lehm-bahng, Soo-mah-teh-rah Seh-lah-tahn',
  );
  assert.equal(spokenPlace(ID('PALEMBANG'), 'en'), 'Pah-lehm-bahng');
  assert.equal(spokenPlace(ID('Kota Palembang'), 'en'), 'Koh-tah Pah-lehm-bahng');
});
