/* Pure text helpers: no DOM, no network. */
export function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
export function joinList(a) { if (a.length < 2) return a.join(''); return `${a.slice(0, -1).join(', ')  } and ${  a[a.length - 1]}`; }
export function plural(n, w, pl) { return `${n  } ${  n === 1 ? w : (pl || `${w  }s`)}`; }
export function lc(s) { return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
export function nice(s) { s = String(s || ''); return s && s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s; }
export function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
export function truncate(s, n) { s = String(s || ''); return s.length > n ? `${s.slice(0, n - 1).trim()  }\u2026` : s; }
export function sentences(t) {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  if (!s) return [];
  const m = s.match(/[^.!?]*[.!?](?=\s|$)/g);
  return m ? m.map((x) => { return x.trim(); }).filter(Boolean) : [s];
}

/* Elements whose text depends on the reading level register here. Switching
   levels rewrites their text in place so the scroll anchor can follow them. */

/* The first `count` sentences. */
export const firstSentences = (text, count) => splitSentences(text).slice(0, count).join(' ');

/* Sentence ends in every language the site offers, including । (Hindi, Bengali) and 。 (Chinese). */
export function splitSentences(text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
    .match(/.+?(?:[.!?؟।]+(?=\s|$)|[。！？]+|$)/g)?.map((s) => s.trim()).filter(Boolean) || [];
}

/* Whole sentences up to `max` characters; always at least the first one. */
export function trimToSentences(text, max = 600) {
  let out = '';
  for (const s of splitSentences(text)) {
    if (out && out.length + s.length > max) break;
    out += (out ? ' ' : '') + s;
  }
  return out;
}

const byteLength = (s) => new TextEncoder().encode(s).length;

/* Splits text into pieces of at most `max` bytes, at sentence ends and then at spaces. */
export function chunkText(text, max) {
  const out = [];
  let current = '';
  const push = (piece) => {
    const joined = current ? `${current} ${piece}` : piece;
    if (byteLength(joined) <= max) { current = joined; return; }
    if (current) out.push(current);
    current = piece;
  };
  for (const s of splitSentences(text)) {
    if (byteLength(s) <= max) push(s);
    else s.split(' ').forEach(push);
  }
  if (current) out.push(current);
  return out;
}

const GENERIC = new Set(['disease', 'syndrome', 'disorder', 'condition', 'type', 'of', 'the', 's', 'and', 'mellitus']);
const words = (name) => norm(name).split(' ').filter((w) => w && !GENERIC.has(w));

/* True when two English names carry the same distinctive words, so that
   "Alzheimer's disease" matches "Alzheimer disease" but not "Alzheimer disease 5". */
export function sameCondition(a, b) {
  const x = new Set(words(a)); const y = new Set(words(b));
  return x.size > 0 && x.size === y.size && [...x].every((w) => y.has(w));
}

/* The name of the recording of a text: the same words always give the same file (FNV-1a, 64 bits).
   A changed text gets a new name, so an outdated recording is never played. */
export function recordingId(text) {
  const plain = String(text).normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[.!?؟।。：:]+$/, '');
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(plain)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return hash.toString(16).padStart(16, '0');
}
