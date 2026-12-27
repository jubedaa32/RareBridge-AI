import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { LANGUAGES } from '../js/i18n/index.js';
import { recordingId } from '../js/lib/text.js';
import { bestVoice } from '../js/services/voices.js';

test('the English interpreter card does not contradict itself', () => {
  assert.match(LANGUAGES.en.card, /I speak English/);
  assert.match(LANGUAGES.en.card, /medical interpreter/);
  assert.doesNotMatch(LANGUAGES.en.card, /I do not speak English/);
});

test('a natural voice wins over the first one listed', () => {
  const voice = (name, lang) => ({ name, lang });
  const voices = [voice('Albert', 'en-US'), voice('Eddy (Spanish (Mexico))', 'es-MX'), voice('Samantha', 'en-US'), voice('Microsoft Ava Online (Natural)', 'en-US'), voice('Mónica', 'es_ES')];
  assert.equal(bestVoice(voices, 'en-US').name, 'Microsoft Ava Online (Natural)');
  assert.equal(bestVoice(voices.slice(0, 3), 'en-US').name, 'Samantha');
  assert.equal(bestVoice(voices, 'es-US').name, 'Mónica');
  assert.equal(bestVoice(voices, 'bn-BD'), null);
});

test('a text finds its recording with or without the final stop', () => {
  assert.equal(recordingId('Hello  there.'), recordingId('Hello there'));
  assert.notEqual(recordingId('Hello there'), recordingId('Hello here'));
});

test('every listed recording exists', () => {
  for (const code of Object.keys(LANGUAGES)) {
    const folder = new URL(`../data/audio/${code}/`, import.meta.url);
    for (const id of JSON.parse(readFileSync(new URL('index.json', folder)))) assert.ok(existsSync(new URL(`${id}.mp3`, folder)), `${code}/${id}`);
  }
});
