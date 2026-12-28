import { h, icon } from '../lib/dom.js';
import { lang, t } from '../i18n/index.js';
import { state } from '../state.js';
import { popularFor } from '../data/popular.js';
import { condition } from '../services/library.js';
import { canSpeak, loadRecordings, speak, stopSpeaking } from '../services/speech.js';
import { audienceRow, levelRow } from './shell.js';
import { translatedInto } from './translated.js';
import { buildSection, READ_ALOUD, SECTIONS_FOR } from './sections.js';

/* What Listen reads in a section, piece by piece: not the charts and table details. tools/audio/audit.mjs uses this too. */
export const readable = (body) => [...body.querySelectorAll('p:not(.source), li, h3, th[scope="row"]')]
  .filter((n) => !n.querySelector('p, li') && !n.closest('td, .bars')).map((n) => n.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean);

/* Shown only while everything in the section has a recording. The text arrives bit by bit. */
function listenButton(body) {
  const button = h('button', { type: 'button', class: 'button quiet small', hidden: true, onclick: toggle });
  let playing = false;
  function paint(on) { playing = on; button.replaceChildren(icon(on ? 'stop' : 'sound'), t(on ? 'stop' : 'listen')); }
  function toggle() {
    if (playing) stopSpeaking();
    else if (speak(readable(body), language, () => paint(false))) paint(true);
  }
  const language = lang();
  const check = () => { button.hidden = !playing && !canSpeak(readable(body), language); };
  new MutationObserver(check).observe(body, { childList: true, characterData: true, subtree: true });
  Promise.all([loadRecordings(language), loadRecordings('en')]).then(check);
  paint(false);
  return h('span', { class: 'listen' }, button);
}

/* The name of the condition in the reader's language, from the best source we have. */
async function paintName(node, d) {
  const english = d.title || d.name;
  const popular = popularFor(d.name);
  const set = (name) => { node.textContent = name; document.title = `${name} | RareBridge AI`; };
  if (lang() === 'en') { set(english); return; }
  if (popular) { set(t(`conditions.${popular.key}`)); return; }
  set(d.localName || english);
  const { name } = await condition(d.id, lang());
  if (name && !d.localName) document.title = `${name} | RareBridge AI`;
  if (!d.localName) translatedInto(node, english, name && { known: Promise.resolve(name) });
}

async function shareLink(button) {
  const url = new URL(location.href);
  url.searchParams.set('lang', state.lang);
  url.searchParams.set('for', state.audience);
  if (state.audience === 'student') url.searchParams.set('level', state.level);
  try {
    if (navigator.share) { await navigator.share({ title: document.title, url: url.href }); return; }
    await navigator.clipboard.writeText(url.href);
    button.lastChild.textContent = t('shared');
  } catch { /* The reader closed the share sheet, or the browser refused. */ }
}

export function diseaseView(d, { change }) {
  const ids = SECTIONS_FOR[state.audience];
  const name = h('h1', { tabindex: '-1' });
  paintName(name, d);

  const sections = ids.map((id) => {
    const body = h('div', { class: 'section-body' });
    body.append(...[buildSection(id, d)].flat(Infinity).filter(Boolean));
    return h('section', { class: 'section', id, 'aria-labelledby': `${id}-title` },
      h('div', { class: 'section-head' }, h('h2', { id: `${id}-title` }, t(`sections.${id}`)), READ_ALOUD.has(id) && listenButton(body)),
      body);
  });

  return [
    h('header', { class: 'disease-head' }, h('div', { class: 'wrap' },
      h('div', { class: 'disease-title' }, h('div', null,
        name,
        lang() !== 'en' && h('p', { class: 'english-name', lang: 'en', dir: 'ltr' }, d.title || d.name),
        d.aliases.length > 0 && lang() === 'en' && h('p', null, t('alsoCalled', { names: d.aliases.join(', ') }))),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'button outline', onclick: (e) => shareLink(e.currentTarget) }, icon('share'), t('share')),
        h('button', { type: 'button', class: 'button outline', onclick: () => window.print() }, icon('print'), t('print')))),
      audienceRow(change),
      state.audience === 'student' && levelRow(change))),
    h('div', { class: 'wrap disease-body' },
      h('nav', { class: 'contents', 'aria-label': t('onThisPage') }, h('ul', null, ids.map((id) => h('li', null, h('a', { href: `#${id}` }, t(`sections.${id}`)))))),
      h('div', { class: 'sections' },
        h('div', { id: 'translationNotice', class: 'notice', hidden: true }),
        sections,
        h('p', { class: 'source' }, t(d.generated ? 'generated' : 'example'))))
  ];
}
