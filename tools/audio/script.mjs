/* What has to be recorded, and which recordings are there.

     node tools/audio/script.mjs            writes tools/audio/script.csv for the voice actor
     node tools/audio/script.mjs index      lists the files in data/audio, after adding some

   Each line of the script names the file to save: data/audio/<language>/<file>.mp3 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { LANGUAGES } from '../../js/i18n/index.js';
import { recordingId, splitSentences } from '../../js/lib/text.js';

const audio = new URL('../../data/audio/', import.meta.url);

/* The fixed texts that the Listen buttons read, and the English that the visit tools say. */
export function lines(code, s, en) {
  const texts = [
    s.urgentTitle, s.urgent, s.confusion, s.steps, s.caring, Object.values(s.alzheimer),
    s.symptomsNote, s.noneListed, s.partMissing, s.treatmentsPlain, s.story.noDefinition
  ];
  if (code === 'en') {
    const cards = Object.values(LANGUAGES).flatMap(({ english, dialects, card }) => card
      || (dialects ? dialects.map(([, name]) => name) : [english]).map((name) => en.card.replace('{language}', name)));
    texts.push(cards, Object.values(en.phrases));
  }
  return [...new Set(texts.flat(2))];
}

/* Whole texts recorded earlier stay whole; new ones are recorded sentence by sentence, because
   readers at different levels see the first few sentences of the same description. */
const latin = (text) => /^[\x20-\x7e]+$/.test(text);
export function pageTexts(pages, code) {
  const exists = (l, text) => existsSync(new URL(`${l}/${recordingId(text)}.mp3`, audio));
  const inEnglish = code !== 'en' && new Set(pages.en);
  return pages[code].filter((text) => !(inEnglish && latin(text) && inEnglish.has(text) && !exists(code, text)))
    .flatMap((text) => (exists(code, text) ? [text] : splitSentences(text)));
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const en = (await import('../../js/i18n/en.js')).default;
  const pages = JSON.parse(readFileSync(new URL('pages.json', import.meta.url))); // Made by audit.mjs.
  const rows = [['language', 'file', 'recorded', 'text']];
  for (const code of Object.keys(LANGUAGES)) {
    const folder = new URL(`${code}/`, audio);
    mkdirSync(folder, { recursive: true });
    if (process.argv[2] === 'index') {
      const ids = readdirSync(folder).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort();
      writeFileSync(new URL('index.json', folder), `${JSON.stringify(ids)}\n`);
      console.log(code, ids.length, 'recordings');
    }
    const fixed = lines(code, (await import(`../../js/i18n/${code}.js`)).default, en);
    for (const text of new Set([...fixed, ...pageTexts(pages, code)])) {
      const id = recordingId(text);
      rows.push([code, `${id}.mp3`, existsSync(new URL(`${id}.mp3`, folder)) ? 'yes' : 'no', text]);
    }
  }
  // The mark at the start tells Excel that the file is UTF-8.
  writeFileSync(new URL('script.csv', import.meta.url), `\ufeff${rows.map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(',')).join('\n')}\n`);
  console.log(rows.length - 1, 'texts in tools/audio/script.csv');
}
