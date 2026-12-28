/* Reading aloud and voice search. Reading aloud plays the recordings in data/audio.
   A text without a recording is read by the best voice this device has. */
import { LANGUAGES } from '../i18n/index.js';
import { fetchJson } from '../lib/http.js';
import { chunkText, recordingId } from '../lib/text.js';
import { bestVoice } from './voices.js';

const root = new URL('../../data/audio/', import.meta.url);
const synth = globalThis.speechSynthesis;
const player = globalThis.Audio && new Audio();
export const canSpeak = Boolean(synth || player);
synth?.getVoices(); // Starts loading the list, which some browsers do late.

/* 'no-cache' asks the server each time, so new recordings are used as soon as they are published.
   Loaded before the reader presses Listen: phones only allow sound that starts right at the tap. */
const recorded = {};
export async function loadRecordings(lang) {
  recorded[lang] ??= new Set();
  if (!recorded[lang].size) recorded[lang] = new Set(await fetchJson(new URL(`${lang}/index.json`, root).href, { cache: 'no-cache' }).catch(() => []));
}

let onStop = null;

export function stopSpeaking() {
  synth?.cancel();
  player?.pause();
  const stopped = onStop;
  onStop = null;
  stopped?.();
}

function playFiles(files, stopped) {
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
}

function useDevice(text, tag, voice, stopped) {
  // Chrome goes silent on long passages, so they are spoken in short pieces.
  const pieces = chunkText(text, 180);
  const finish = () => { if (onStop === stopped) { onStop = null; stopped(); } };
  pieces.forEach((piece, i) => {
    const u = new SpeechSynthesisUtterance(piece);
    u.lang = tag;
    if (voice) u.voice = voice;
    u.rate = 0.9;
    if (i === pieces.length - 1) u.onend = finish;
    u.onerror = finish;
    synth.speak(u);
  });
}

/* Reads the texts one after another. All come from recordings or none do, so the voice does not
   change halfway. Returns 'recording' or 'device', or false when there is no recording and no voice for the language. */
export function speak(texts, lang, stopped) {
  stopSpeaking();
  if (!texts.length) return false;
  const ids = texts.map(recordingId);
  if (player && ids.every((id) => recorded[lang]?.has(id))) {
    onStop = stopped;
    playFiles(ids.map((id) => new URL(`${lang}/${id}.mp3`, root).href), stopped);
    return 'recording';
  }
  if (!synth) return false;
  const tag = LANGUAGES[lang].speech;
  const voices = synth.getVoices();
  const voice = bestVoice(voices, tag);
  if (!voice && voices.length) return false;
  onStop = stopped;
  useDevice(texts.join(' '), tag, voice, stopped);
  return 'device';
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
