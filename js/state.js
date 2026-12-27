/* The reader's choices: language, audience, reading level and text size.
   A shared link wins over saved choices, and saved choices win over the browser's language. */
import { LANGUAGES } from './i18n/index.js';

export const AUDIENCES = ['patient', 'caregiver', 'student', 'professional'];
export const LEVELS = ['middle_school', 'high_school', 'undergraduate', 'grad_med'];
export const SIZES = ['normal', 'large', 'largest'];
const ALLOWED = { lang: Object.keys(LANGUAGES), audience: AUDIENCES, level: LEVELS, size: SIZES };
const STORE = 'rarebridge.choices.v1';

export function chooseInitial({ query, saved, browserLanguages }) {
  const guess = browserLanguages.map((l) => l.split('-')[0]).find((l) => l in LANGUAGES) || 'en';
  const defaults = { lang: guess, audience: 'patient', level: 'high_school', size: 'normal' };
  const linked = { lang: query.get('lang'), audience: query.get('for'), level: query.get('level') };
  return Object.fromEntries(Object.keys(defaults).map((key) => {
    const valid = [linked[key], saved[key]].find((v) => ALLOWED[key].includes(v));
    return [key, valid || defaults[key]];
  }));
}

export const state = {};

export function loadState() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* storage is off */ }
  Object.assign(state, chooseInitial({
    query: new URLSearchParams(location.search), saved, browserLanguages: navigator.languages || ['en']
  }));
}

export function saveState(changes) {
  Object.assign(state, changes);
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* storage is off */ }
}

/* Students choose their level. Other readers get the text that suits them. */
export function activeLevel() {
  if (state.audience === 'student') return state.level;
  return state.audience === 'professional' ? 'grad_med' : 'middle_school';
}
export const isPlain = () => state.audience === 'patient' || state.audience === 'caregiver';
