/* Conditions offered on the home page. `query` is the English name sent to the database;
   the shown name comes from the `conditions` strings of each language. */
import { sameCondition } from '../lib/text.js';

export const POPULAR = [
  { key: 'alzheimer', query: 'Alzheimer disease' },
  { key: 'diabetes', query: 'type 2 diabetes mellitus' },
  { key: 'hypertension', query: 'hypertensive disorder' },
  { key: 'asthma', query: 'asthma' },
  { key: 'parkinson', query: 'Parkinson disease' },
  { key: 'sickle', query: 'sickle cell disease', rare: true },
  { key: 'cf', query: 'cystic fibrosis', rare: true },
  { key: 'fabry', query: 'Fabry disease', rare: true }
];

/* Popular conditions whose shown name contains what the reader typed. */
export function popularMatching(text, names) {
  const typed = text.toLocaleLowerCase().trim();
  return typed.length < 2 ? [] : POPULAR.filter((p) => names[p.key].toLocaleLowerCase().includes(typed))
    .map((p) => ({ name: names[p.key], english: p.query }));
}

export const popularFor = (name) => POPULAR.find((p) => sameCondition(p.query, name)) || null;
export const isAlzheimer = (name) => sameCondition(name, 'Alzheimer disease');
export const isDementia = (name) => /alzheimer|dementia/i.test(name);
