import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { LANGUAGES } from '../js/i18n/index.js';
import { recordingId } from '../js/lib/text.js';

test('the English interpreter card does not contradict itself', () => {
  assert.match(LANGUAGES.en.card, /I speak English/);
  assert.match(LANGUAGES.en.card, /medical interpreter/);
  assert.doesNotMatch(LANGUAGES.en.card, /I do not speak English/);
});

test('the device voice is never used', () => {
  const files = readdirSync(new URL('../js/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js'));
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8'), /speechSynthesis|SpeechSynthesisUtterance/, f);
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
