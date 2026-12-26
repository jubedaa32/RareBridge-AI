import { language, t } from '../i18n/index.js';
import { popularMatching } from '../data/popular.js';
import { soft } from '../lib/http.js';
import { sameCondition } from '../lib/text.js';
import { searchDiseases } from './openTargets.js';
import { toEnglish } from './translate.js';
import { findNames } from './wikipedia.js';

/* English names for what the reader typed: names stored on this site, then Wikidata, and
   computer translation only when neither knows the word. */
async function englishNames(text, lang) {
  const own = popularMatching(text, t('conditions'));
  if (lang === 'en') return own;
  const names = [...own, ...(await soft(findNames(text, lang)) || [])];
  if (names.length) return names;
  const english = await soft(toEnglish(text, language().machine || lang));
  return english ? [{ name: text, english, guess: true }] : [];
}

/* The disease database only understands English. A match found through another name counts
   only when the English names agree, except for a translated guess, which lists what it finds. */
export async function searchConditions(text, lang) {
  const names = await englishNames(text, lang);
  const [direct, ...lists] = await Promise.all([
    searchDiseases(text),
    ...names.map((n) => soft(searchDiseases(n.english)))
  ]);
  const byId = new Map();
  const add = (hit) => { if (!byId.has(hit.id)) byId.set(hit.id, hit); };
  names.forEach((n, i) => {
    const hits = lists[i] || [];
    const hit = hits.find((candidate) => sameCondition(n.english, candidate.name));
    if (hit) add({ ...hit, localName: lang === 'en' ? null : n.name });
    if (n.guess) hits.forEach(add);
  });
  direct.forEach(add);
  return [...byId.values()].slice(0, 8);
}
