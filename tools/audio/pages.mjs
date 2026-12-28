/* Collects what the Listen buttons read on the often searched condition pages, for patients and
   caregivers, in the languages that have these recordings.

     node tools/audio/pages.mjs        (Node 24 behind a proxy: set NODE_USE_ENV_PROXY=1)

   Writes pages.json for script.mjs. Wikipedia introductions are kept in data/intros.json, so the
   text on the page stays the one that was recorded; delete an entry there to fetch it again.
   Symptoms and medicines come from the live database: run this again when it changes. */
import { readFileSync, writeFileSync } from 'node:fs';
import { setLanguage, LANGUAGES, t } from '../../js/i18n/index.js';
import { isAlzheimer, POPULAR } from '../../js/data/popular.js';
import { FABRY } from '../../js/data/fabry.js';
import { sameCondition } from '../../js/lib/text.js';
import { fetchDisease, searchDiseases } from '../../js/services/openTargets.js';
import { DISEASE_FILES, shardOf, SYMPTOM_FILES } from '../../js/services/library.js';
import { fetchIntro } from '../../js/services/wikipedia.js';

const RECORDED = ['en', 'es'];
const file = (path) => new URL(`../../data/${path}`, import.meta.url);
const read = (path) => JSON.parse(readFileSync(file(path)));
const library = (lang, name) => (lang === 'en' ? {} : read(`i18n/${lang}/${name}.json`));

const diseases = await Promise.all(POPULAR.map(async ({ key, query }) => {
  if (sameCondition(query, FABRY.name)) return { key, d: FABRY };
  const hits = await searchDiseases(query);
  return { key, d: await fetchDisease((hits.find((x) => sameCondition(x.name, query)) || hits[0]).id) };
}));

const intros = read('intros.json');
const pages = {};
for (const lang of RECORDED) {
  await setLanguage(lang);
  const phrases = library(lang, 'phrases');
  const texts = [];
  for (const { key, d } of diseases) {
    if (!isAlzheimer(d.name)) {
      if (d.curated && lang === 'en') texts.push(d.overview.middle_school);
      else {
        intros[lang][key] ??= await fetchIntro(d.name, LANGUAGES[lang].wiki)
          || { text: library(lang, `conditions-${shardOf(d.id, DISEASE_FILES)}`)[d.id]?.[1] || d.definition };
        texts.push(intros[lang][key].text);
      }
      for (const s of d.symptoms.slice(0, 8)) {
        const name = (s.id && library(lang, `symptoms-${shardOf(s.id, SYMPTOM_FILES)}`)[s.id.replace(':', '_')]) || phrases[s.text] || s.text;
        const label = !s.tier && s.label && (t('freq')[s.label.toLowerCase()] || s.label);
        texts.push(label ? `${name} ${label}` : name);
      }
    }
    texts.push(...(d.approvedNames || d.current.map((m) => m.name)).slice(0, 24));
  }
  pages[lang] = [...new Set(texts)];
  console.log(lang, pages[lang].length, 'texts');
}
writeFileSync(file('intros.json'), `${JSON.stringify(intros, null, 1)}\n`);
writeFileSync(new URL('pages.json', import.meta.url), `${JSON.stringify(pages, null, 1)}\n`);
