/* Picks the most natural voice a device offers. Devices list old and joke voices next to good
   ones, often first, so the first match can sound like a robot. */
const NATURAL = /natural|neural|premium|enhanced|siri|wavenet/i;
const ROBOTIC = /espeak|compact|eloquence|\b(albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i;

function score(voice, tag) {
  const about = `${voice.name} ${voice.voiceURI || ''}`;
  let points = voice.lang.replace('_', '-') === tag ? 2 : 0;
  if (NATURAL.test(about)) points += 8;
  else if (/google/i.test(about)) points += 4;
  if (ROBOTIC.test(about)) points -= 8;
  return points;
}

export function bestVoice(voices, tag) {
  const base = tag.split('-')[0];
  return voices.filter((v) => v.lang.split(/[-_]/)[0] === base)
    .reduce((best, v) => (!best || score(v, tag) > score(best, tag) ? v : best), null);
}
