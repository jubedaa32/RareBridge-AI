/* Computer translation for database text that exists only in English.
   Order: saved copy, the browser's own translator (stays on the device), then MyMemory. */
import { TRANSLATE_URL } from '../config.js';
import { fetchJson, withParams } from '../lib/http.js';
import { chunkText } from '../lib/text.js';

const STORE = 'rarebridge.translations.v1';
const MAX_SAVED = 400;
const MAX_CHUNK = 450; // MyMemory accepts at most 500 bytes per request.
const PARALLEL = 3;

let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* storage is off */ }

function save(key, value) {
  saved[key] = value;
  const keys = Object.keys(saved);
  if (keys.length > MAX_SAVED) delete saved[keys[0]];
  try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* storage is off or full */ }
}

/* Some browsers list the translator but never answer, so each step gets a time limit. */
const DEVICE_LIMIT_MS = 4000;
const inTime = (promise) => Promise.race([promise, new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), DEVICE_LIMIT_MS); })]);

const devices = new Map();
/* Only uses a model that is already on the device: a download needs a click and can be large. */
function deviceTranslator(target) {
  if (!('Translator' in globalThis)) return Promise.resolve(null);
  if (!devices.has(target)) {
    const pair = { sourceLanguage: 'en', targetLanguage: target };
    devices.set(target, inTime(globalThis.Translator.availability(pair)
      .then((state) => (state === 'available' ? globalThis.Translator.create(pair) : null)))
      .catch(() => null));
  }
  return devices.get(target);
}

let running = 0;
const waiting = [];
async function limited(task) {
  if (running >= PARALLEL) await new Promise((resolve) => { waiting.push(resolve); });
  running += 1;
  try { return await task(); } finally { running -= 1; waiting.shift()?.(); }
}

const decode = (html) => new DOMParser().parseFromString(html, 'text/html').documentElement.textContent;

let exhausted = false; // The free daily allowance is used up: stop asking.
async function online(text, target, from = 'en') {
  const parts = await Promise.all(chunkText(text, MAX_CHUNK).map((part) => limited(async () => {
    if (exhausted) throw new Error('quota');
    const json = await fetchJson(withParams(TRANSLATE_URL, { q: part, langpair: `${from}|${target}` }));
    const out = json.responseData?.translatedText;
    if (Number(json.responseStatus) === 429 || json.quotaFinished || /MYMEMORY WARNING/i.test(out || '')) exhausted = true;
    if (exhausted || Number(json.responseStatus) !== 200 || !out) throw new Error('translation failed');
    return decode(out);
  })));
  return parts.join(' ');
}

/* A condition typed in the reader's language, in English. */
export const toEnglish = (text, from) => online(text, 'en', from);

export async function translate(text, target) {
  const key = `${target}|${text}`;
  if (saved[key]) return saved[key];
  const device = await deviceTranslator(target);
  const onDevice = device && await inTime(device.translate(text)).catch(() => null);
  const out = onDevice || await online(text, target);
  save(key, out);
  return out;
}
