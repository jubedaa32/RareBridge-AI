/* Which Listen buttons have all their recordings, and which texts are missing.

     npm start                                  (in another terminal)
     node tools/audio/audit.mjs                 the often searched conditions, every reader and language
     node tools/audio/audit.mjs MONDO_0005277   any other condition, by its Open Targets id
     node tools/audio/audit.mjs --write         also updates pages.json, the texts that script.mjs lists

   Needs Playwright with Chromium (npx playwright install chromium). It builds the real pages, so
   it reads what a reader would hear. Run it again now and then: symptoms and medicines come from a
   live database, and a new one has no recording yet. SITE=<address> audits another copy. */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { LANGUAGES } from '../../js/i18n/index.js';
import { POPULAR } from '../../js/data/popular.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const site = process.env.SITE || 'http://localhost:8000/';
const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: 'localhost' };
const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const conditions = ids.length ? ids.map((id) => ({ key: id, id })) : POPULAR;

/* Runs in the page: { 'patient overview': ['text', ...] } */
async function collect({ base, lang, condition }) {
  const load = (path) => import(new URL(`js/${path}`, base).href);
  const [i18n, { state, LEVELS }, view, sections, source, text, { FABRY }] = await Promise.all(['i18n/index.js', 'state.js', 'views/disease.js',
    'views/sections.js', 'services/openTargets.js', 'lib/text.js', 'data/fabry.js'].map(load));
  await i18n.setLanguage(lang);
  let d = FABRY;
  if (condition.id || !text.sameCondition(condition.query, FABRY.name)) {
    const hits = condition.id ? [condition] : await source.searchDiseases(condition.query);
    d = await source.fetchDisease((hits.find((x) => !condition.id && text.sameCondition(x.name, condition.query)) || hits[0]).id);
  }
  const views = ['patient', 'caregiver', 'professional'].map((audience) => [audience, audience, 'high_school'])
    .concat(LEVELS.map((level) => [`student ${level}`, 'student', level]));
  const found = {};
  for (const [name, audience, level] of views) {
    Object.assign(state, { lang, audience, level });
    const box = document.createElement('div');
    box.append(...view.diseaseView(d, { change() {} }));
    document.body.append(box);
    await new Promise((done) => { setTimeout(done, 1200); });
    for (let i = 0; i < 40 && box.querySelector('#overview [aria-busy]'); i += 1) await new Promise((done) => { setTimeout(done, 250); });
    for (const id of sections.SECTIONS_FOR[audience].filter((x) => sections.READ_ALOUD.has(x))) {
      const section = box.querySelector(`#${id}`);
      found[`${name} ${id}`] = { texts: view.readable(section.querySelector('.section-body')), button: !section.querySelector('.listen button').hidden };
    }
    box.remove();
  }
  return found;
}

const browser = await chromium.launch({ proxy: proxy || undefined });
const texts = Object.fromEntries(Object.keys(LANGUAGES).map((l) => [l, new Set()]));
const jobs = conditions.flatMap((condition) => Object.keys(LANGUAGES).map((lang) => ({ condition, lang })));
const totals = {};
async function work() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const page = await browser.newPage();
    try {
      await page.goto(site);
      const found = await page.evaluate(collect, { base: site, ...job });
      const silent = Object.entries(found).filter(([, s]) => !s.button).map(([name]) => name);
      Object.values(found).forEach((s) => s.texts.forEach((x) => texts[job.lang].add(x)));
      const total = totals[job.lang] ??= { buttons: 0, all: 0 };
      total.all += Object.keys(found).length;
      total.buttons += Object.keys(found).length - silent.length;
      console.log(`${job.lang} ${job.condition.key}: ${silent.length ? `no recording for ${silent.join(', ')}` : 'all recorded'}`);
    } catch (error) { console.log(`${job.lang} ${job.condition.key}: could not be checked (${error.message.split('\n')[0]})`); process.exitCode = 1; }
    await page.close();
  }
}
await Promise.all(Array.from({ length: 8 }, work));
await browser.close();
console.table(totals);
if (process.argv.includes('--write')) {
  writeFileSync(new URL('pages.json', import.meta.url), `${JSON.stringify(Object.fromEntries(Object.entries(texts).map(([l, s]) => [l, [...s].sort()])), null, 1)}\n`);
}
