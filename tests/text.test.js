import assert from 'node:assert/strict';
import test from 'node:test';
import bn from '../js/i18n/bn.js';
import zh from '../js/i18n/zh.js';
import { popularMatching } from '../js/data/popular.js';
import { chunkText, sameCondition, trimToSentences } from '../js/lib/text.js';

test('sameCondition matches spelling variants but not different conditions', () => {
  assert.ok(sameCondition('Alzheimer\'s disease', 'Alzheimer disease'));
  assert.ok(sameCondition('type 2 diabetes', 'type 2 diabetes mellitus'));
  assert.ok(!sameCondition('type 1 diabetes', 'type 2 diabetes mellitus'));
  assert.ok(!sameCondition('Alzheimer disease', 'Alzheimer disease 5'));
  assert.ok(!sameCondition('disease', 'syndrome'));
});

test('trimToSentences keeps whole sentences in several scripts', () => {
  assert.equal(trimToSentences('One is here. Two is here.', 14), 'One is here.');
  assert.equal(trimToSentences('यह एक है। यह दो है।', 10), 'यह एक है।');
  assert.equal(trimToSentences('这是一。这是二。', 5), '这是一。');
  assert.equal(trimToSentences(undefined), '');
});

test('chunkText loses no words and respects the byte limit', () => {
  const text = 'আলঝেইমার মস্তিষ্কের একটি রোগ। এটি ধীরে ধীরে স্মৃতির ক্ষতি করে। '.repeat(8).trim();
  const parts = chunkText(text, 200);
  assert.equal(parts.join(' '), text);
  parts.forEach((p) => assert.ok(new TextEncoder().encode(p).length <= 200));
});

test('stored names are found from part of the word, in the reader\'s script', () => {
  assert.deepEqual(popularMatching('আলঝেইমার', bn.conditions).map((p) => p.english), ['Alzheimer disease']);
  assert.deepEqual(popularMatching('糖尿病', zh.conditions).map((p) => p.english), ['type 2 diabetes mellitus']);
  assert.deepEqual(popularMatching('x', zh.conditions), []);
});
