/* Reading aloud and voice search. Both depend on what the browser offers. */
import { chunkText } from '../lib/text.js';

const synth = globalThis.speechSynthesis;
export const canSpeak = Boolean(synth);
synth?.getVoices(); // Starts loading the list, which some browsers do late.

let onStop = null;

function findVoice(tag) {
  const voices = synth.getVoices();
  const base = tag.split('-')[0];
  return voices.find((v) => v.lang.replace('_', '-') === tag)
    || voices.find((v) => v.lang.split(/[-_]/)[0] === base);
}

export function stopSpeaking() {
  synth?.cancel();
  onStop?.();
  onStop = null;
}

/* Returns false when this device has no voice for the language. */
export function speak(text, tag, stopped) {
  stopSpeaking();
  const voice = findVoice(tag);
  if (!voice && synth.getVoices().length) return false;
  onStop = stopped;
  // Chrome goes silent on long passages, so they are spoken in short pieces.
  const parts = chunkText(text, 180);
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part);
    u.lang = tag;
    if (voice) u.voice = voice;
    u.rate = 0.9;
    if (i === parts.length - 1) u.onend = () => { if (onStop === stopped) { onStop = null; stopped(); } };
    u.onerror = () => { if (onStop === stopped) { onStop = null; stopped(); } };
    synth.speak(u);
  });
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
