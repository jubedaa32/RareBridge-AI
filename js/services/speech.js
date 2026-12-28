/* Reading aloud and voice search. Reading aloud only ever plays the recordings in data/audio:
   the device's own voice is never used, because it sounds like a robot on many devices. */
import { fetchJson } from '../lib/http.js';
import { recordingId, splitSentences } from '../lib/text.js';

const root = new URL('../../data/audio/', import.meta.url);
const player = globalThis.Audio && new Audio();

/* 'no-cache' asks the server each time, so new recordings are used as soon as they are published.
   Loaded before the reader presses Listen: phones only allow sound that starts right at the tap. */
const recorded = {};
export async function loadRecordings(lang) {
  recorded[lang] ??= new Set();
  if (!recorded[lang].size) recorded[lang] = new Set(await fetchJson(new URL(`${lang}/index.json`, root).href, { cache: 'no-cache' }).catch(() => []));
}

/* The recordings of the texts, in order, or null when any is missing: leaving a part out
   without saying so could mislead. A text is recorded whole or sentence by sentence. */
function findRecordings(texts, lang) {
  // Medicine names are shown in English in every language, so they have one English recording.
  const folder = (text) => [lang, 'en'].find((l) => recorded[l]?.has(recordingId(text)));
  const pieces = texts.flatMap((text) => (folder(text) ? [text] : splitSentences(text)));
  return player && pieces.length && pieces.every(folder) ? pieces.map((text) => new URL(`${folder(text)}/${recordingId(text)}.mp3`, root).href) : null;
}
export const canSpeak = (texts, lang) => Boolean(findRecordings(texts, lang));

let onStop = null;

export function stopSpeaking() {
  player?.pause();
  const stopped = onStop;
  onStop = null;
  stopped?.();
}

/* Plays the texts one after another. Returns false when they are not all recorded. */
export function speak(texts, lang, stopped = () => {}) {
  stopSpeaking();
  const files = findRecordings(texts, lang);
  if (!files) return false;
  onStop = stopped;
  const finish = () => { if (onStop === stopped) stopSpeaking(); };
  const next = () => {
    if (onStop !== stopped) return;
    const file = files.shift();
    if (!file) { finish(); return; }
    player.src = file;
    player.play().catch(finish);
  };
  player.onended = next;
  player.onerror = finish;
  next();
  return true;
}

const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const canListen = Boolean(Recognition);

export function listen(tag) {
  return new Promise((resolve, reject) => {
    const r = new Recognition();
    r.lang = tag;
    r.onresult = (e) => resolve(e.results[0][0].transcript.replace(/[.。।؟?]+$/, ''));
    r.onerror = (e) => reject(new Error(e.error));
    r.onend = () => reject(new Error('no-speech'));
    r.start();
  });
}
