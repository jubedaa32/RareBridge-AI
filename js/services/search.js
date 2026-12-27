import { language, t } from '../i18n/index.js';
import { popularMatching } from '../data/popular.js';
import { soft } from '../lib/http.js';
import { sameCondition } from '../lib/text.js';
import { searchNames } from './library.js';
import { searchDiseases } from './openTargets.js';
import { toEnglish } from './translate.js';
import { findNames } from './wikipedia.js';

const LIMIT = 8;

/* English names for words the site's own list does not know: Wikidata, then a translator. */
async function outsideNames(text, lang) {
  const names = await soft(findNames(text, lang)) || [];
  if (names.length) return names;
  const english = await soft(toEnglish(text, language().machine || lang));
  return english ? [{ name: text, english, guess: true }] : [];
}

/* The disease database only understands English, so other languages are looked up in the
   names that ship with the site first. An outside name counts only when the English names
   agree, except for a translated guess, which lists what it finds. */
export async function searchConditions(text, lang) {
  const own = popularMatching(text, t('conditions'));
  const [direct, listed] = await Promise.all([searchDiseases(text), lang === 'en' ? [] : searchNames(text, lang, LIMIT)]);
  const names = own.length || listed.length || direct.length || lang === 'en' ? own : await outsideNames(text, lang);
  const lists = await Promise.all(names.map((n) => soft(searchDiseases(n.english))));
  const byId = new Map();
  const add = (hit) => { if (!byId.has(hit.id)) byId.set(hit.id, hit); };
  names.forEach((n, i) => {
    const hits = lists[i] || [];
    const hit = hits.find((candidate) => sameCondition(n.english, candidate.name));
    if (hit) add({ ...hit, localName: lang === 'en' ? null : n.name });
    if (n.guess) hits.forEach(add);
  });
  listed.forEach(add);
  direct.forEach(add);
  return [...byId.values()].slice(0, LIMIT);
}
