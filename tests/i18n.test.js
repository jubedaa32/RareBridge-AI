import assert from 'node:assert/strict';
import test from 'node:test';
import { LANGUAGES } from '../js/i18n/index.js';
import en from '../js/i18n/en.js';

/* Flattens nested strings to { 'sections.overview': '...' }. */
function flat(value, path = '') {
  if (typeof value === 'string') return { [path]: value };
  return Object.assign({}, ...Object.entries(value).map(([k, v]) => flat(v, `${path}.${k}`)));
}
const slots = (text) => (text.match(/\{\w+\}/g) || []).sort().join();
const english = flat(en);

for (const code of Object.keys(LANGUAGES).filter((c) => c !== 'en')) {
  test(`${code} has every string, with the same {slots}`, async () => {
    const strings = flat((await import(`../js/i18n/${code}.js`)).default);
    assert.deepEqual(Object.keys(strings).sort(), Object.keys(english).sort());
    for (const [key, text] of Object.entries(strings)) {
      assert.ok(text.trim(), `${key} is empty`);
      assert.equal(slots(text), slots(english[key]), key);
    }
  });
}
