import test from 'node:test';
import assert from 'node:assert/strict';

import { OFF_VOICE, TTS_VOICES, ttsVoiceList, voiceById, voiceLabel, fromServerVoice, setVoices } from '../js/tts.js';
import { STATIC_VOICES } from '../js/voices.js';

/* The setup screen shipped as a dropdown reading "tts.enUS", and a static host
   offered four voices because the full list only came from the API. */

test('the bundled catalogue is offered before any server answers', () => {
  const voices = ttsVoiceList();
  assert.equal(voices[0].id, 'off', 'off is always first');
  assert.ok(voices.length >= 40, `expected the whole catalogue, got ${voices.length}`);
  assert.equal(voices.length, STATIC_VOICES.length + 1);

  const ids = voices.map((voice) => voice.id);
  assert.ok(ids.includes('id-ID-GadisNeural'));
  assert.ok(ids.includes('en-US'), 'the old id still resolves');
  assert.equal(new Set(ids).size, ids.length, 'no duplicate ids');
});

test('no option can print a raw dictionary key', () => {
  for (const voice of ttsVoiceList()) {
    const text = voiceLabel(voice, 'id');
    assert.ok(text && !text.startsWith('tts.'), `${voice.id} rendered "${text}"`);
  }
});

test('a key is translated and a real name is left alone', () => {
  assert.equal(voiceLabel({ id: 'en-US', label: 'tts.enUS' }, 'id'), 'English (US)');
  assert.equal(voiceLabel({ id: 'en-U3', label: 'tts.enUS' }, 'en'), 'English (US)');
  assert.equal(voiceLabel({ id: 'id', label: 'tts.id' }, 'en'), 'Indonesian');
  assert.equal(voiceLabel({ id: 'off', label: 'tts.off' }, 'en'), 'Off');
  assert.equal(voiceLabel({ id: 'x', label: 'Gadis · Indonesia' }, 'en'), 'Gadis · Indonesia');
});

test('an unknown key falls back to the id, not to the key', () => {
  assert.equal(voiceLabel({ id: 'pl-PL-ZofiaNeural', label: 'tts.somethingMissing' }, 'id'), 'pl-PL-ZofiaNeural');
  assert.equal(voiceLabel({ id: 'bare' }, 'id'), 'bare');
  assert.equal(voiceLabel(null, 'id'), '');
});

test('the cloud flags decide how a voice is played', () => {
  const neural = voiceById('id-ID-GadisNeural');
  assert.equal(neural.cloud, true, 'a neural voice goes through the proxy');
  assert.equal(neural.lang, 'id');

  const google = voiceById('en-GB');
  assert.equal(google.cloud, false, 'the Google voices play straight from the browser');
  assert.equal(google.tl, 'en-GB');

  assert.equal(voiceById('off'), OFF_VOICE);
  assert.equal(voiceById('nope').id, 'off');
});

test('the server list still wins, and the fallback survives it', () => {
  const before = ttsVoiceList().map((voice) => voice.id);
  setVoices([fromServerVoice({ id: 'id-ID-GadisNeural', label: 'Gadis · Indonesia', locale: 'id-ID', language: 'id', group: 'id', provider: 'edge' })]);
  try {
    assert.deepEqual(ttsVoiceList().map((voice) => voice.id), ['off', 'id-ID-GadisNeural']);
  } finally {
    setVoices(TTS_VOICES.slice(1));
  }
  assert.deepEqual(ttsVoiceList().map((voice) => voice.id), ['off', 'id', 'en-US', 'en-GB']);
  assert.ok(before.length > 3, 'the bundled catalogue was the starting point');
});
