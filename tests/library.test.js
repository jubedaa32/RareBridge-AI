/* Every condition must work in every language, so the shipped translations are checked for gaps. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FABRY } from '../js/data/fabry.js';
import { LANGUAGES } from '../js/i18n/index.js';
import { DISEASE_FILES, shardOf, SYMPTOM_FILES } from '../js/services/library.js';
import { isCondition } from '../js/services/openTargets.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../data/i18n/${path}.json`, import.meta.url), 'utf8'));
const all = (lang, kind, count) => Array.from({ length: count }, (_, i) => read(`${lang}/${kind}-${i}`));
const index = read('index');
const codes = Object.keys(LANGUAGES).filter((code) => code !== 'en');

function texts(value) {
  if (typeof value === 'string') return [value];
  return value && typeof value === 'object' ? Object.values(value).flatMap(texts) : [];
}

test('ids are split the way the build tool splits them', () => {
  assert.equal(shardOf('MONDO_0004975', 128), 4975 % 128);
  assert.equal(shardOf('HP:0001250', 16), 1250 % 16);
});

for (const code of codes) {
  test(`${code}: every condition has a name, and a description where English has one`, () => {
    const files = all(code, 'conditions', DISEASE_FILES);
    const described = new Set(index.described);
    const noName = [], noText = [];
    for (const id of index.conditions) {
      const [name, text] = files[shardOf(id, DISEASE_FILES)][id] || [];
      if (!name) noName.push(id);
      if (described.has(id) && !text) noText.push(id);
    }
    assert.deepEqual(noName, []);
    assert.deepEqual(noText, []);
  });

  test(`${code}: every symptom has a name`, () => {
    const files = all(code, 'symptoms', SYMPTOM_FILES);
    assert.deepEqual(index.symptoms.filter((id) => !files[shardOf(id, SYMPTOM_FILES)][id]), []);
  });

  test(`${code}: areas of medicine and the Fabry example are translated`, () => {
    const phrases = read(`${code}/phrases`);
    const example = [FABRY.overview, FABRY.symptomsSummary, FABRY.symptoms.map((s) => s.text), FABRY.inheritance.map((i) => i.text),
      FABRY.genes.map((g) => [g.inheritance, g.penetrance, g.variants]), FABRY.engineering.map((e) => [e.domain, e.title, e.body]),
      FABRY.current.concat(FABRY.emerging).map((m) => m.how.map((h) => h.english)), FABRY.emerging.map((m) => [m.stage, m.describes && m.name]),
      FABRY.timeline.map((e) => [e.title, e.summary])];
    assert.deepEqual([...texts(example), ...index.areas].filter((english) => !phrases[english]), []);
  });
}

test('search leaves out lab measurements', () => {
  assert.equal(isCondition({ id: 'OBA_2041762' }), false);
  assert.equal(isCondition({ id: 'EFO_0004468', object: { therapeuticAreas: [{ id: 'EFO_0001444' }] } }), false);
  assert.equal(isCondition({ id: 'MONDO_0004975', object: { therapeuticAreas: [{ id: 'EFO_0000618' }] } }), true);
});
