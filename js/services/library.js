/* Translations that ship with the site, made by tools/build-library. They cover every
   condition in the disease database, so a page does not depend on an outside translator.
   Files are split so that a page downloads only the few small ones it needs. */
import { fetchJson } from '../lib/http.js';
import { norm } from '../lib/text.js';

const root = new URL('../../data/i18n/', import.meta.url);
const load = (lang, file) => fetchJson(new URL(`${lang}/${file}.json`, root).href).catch(() => ({}));

/* The same split as tools/build-library/pack.py. */
export const shardOf = (id, count) => Number(String(id).match(/\d+$/)?.[0] || 0) % count;
export const DISEASE_FILES = 128;
export const SYMPTOM_FILES = 16;

/* { name, text } of a condition, or an empty object. */
export async function condition(id, lang) {
  if (lang === 'en' || !id) return {};
  const [name, text] = (await load(lang, `conditions-${shardOf(id, DISEASE_FILES)}`))[id] || [];
  return { name, text };
}

export async function symptom(id, lang) {
  return id ? (await load(lang, `symptoms-${shardOf(id, SYMPTOM_FILES)}`))[id.replace(':', '_')] : undefined;
}

/* Wikipedia introductions of the often searched conditions, kept so that they match their recording.
   null means that Wikipedia has no suitable one, and the database description is shown. */
export const storedIntro = async (key, lang) => (await fetchJson(new URL('../intros.json', root).href).catch(() => ({})))[lang]?.[key];

/* Fixed English phrases: areas of medicine and the Fabry example. */
export const phrase = async (english, lang) => (await load(lang, 'phrases'))[english];

/* Conditions whose name in this language contains the text: exact names, then names that
   start with it, then the rest, shortest first. */
export async function searchNames(text, lang, limit = 8) {
  const typed = text.toLocaleLowerCase().trim();
  if (!typed) return [];
  const names = await load(lang, 'names');
  const found = [];
  for (const [id, name] of Object.entries(names)) {
    const at = name.toLocaleLowerCase().indexOf(typed);
    if (at >= 0) found.push({ id, localName: name, rank: (name.length === typed.length ? 0 : at === 0 ? 1000 : 2000) + name.length });
  }
  return found.sort((a, b) => a.rank - b.rank || norm(a.id).localeCompare(norm(b.id))).slice(0, limit);
}
