/* English database text shown in the reader's language. The translation comes from the site's
   own library when there is one, and from the online translator only for live text such as
   study titles. The notice says when a computer translated something. */
import { $, h, link } from '../lib/dom.js';
import { lang, language, t } from '../i18n/index.js';
import { phrase } from '../services/library.js';
import { translate } from '../services/translate.js';

let pieces = [];
let showEnglish = false;

export function resetTranslations() { pieces = []; showEnglish = false; }

function paint(piece) {
  const useTranslation = piece.translation && !showEnglish;
  piece.node.textContent = useTranslation ? piece.translation : piece.english;
  piece.node.lang = useTranslation ? language().html || lang() : 'en';
  piece.node.dir = useTranslation ? language().dir || 'ltr' : 'ltr';
}

/* Study titles are translated when they come into view, to save the daily allowance. */
function whenVisible(node) {
  return new Promise((resolve) => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { observer.disconnect(); resolve(); }
    }, { rootMargin: '200px' });
    observer.observe(node);
  });
}

/* Fills `node` with `english` in the reader's language. `known` is a promise of the
   library's translation; `official` marks text that people, not a computer, translated. */
export function translatedInto(node, english, { known, official = false } = {}) {
  node.textContent = english;
  if (lang() === 'en' || !english) return node;
  const piece = { node, english, translation: null, machine: !official, failed: false };
  pieces.push(piece);
  paint(piece);
  const mine = pieces;
  const target = language().machine || lang();
  Promise.resolve(known || phrase(english, lang()))
    .then(async (text) => {
      if (text) return text;
      await whenVisible(node);
      piece.machine = true;
      return translate(english, target);
    })
    .then((text) => { piece.translation = text; })
    .catch(() => { piece.failed = true; })
    .finally(() => {
      if (mine !== pieces) return; // The page has been redrawn since.
      paint(piece);
      paintNotice();
    });
  return node;
}

export const translated = (tag, attrs, english, options) => translatedInto(h(tag, attrs), english, options);

export function paintNotice() {
  const box = $('#translationNotice');
  if (!box) return;
  const done = pieces.some((p) => p.translation);
  const machine = pieces.some((p) => p.translation && p.machine);
  const failed = pieces.filter((p) => p.failed);
  box.hidden = !machine && !failed.length;
  const missing = failed.map((p) => p.english).join('\n').slice(0, 1500);
  box.replaceChildren(
    h('p', null, [machine && t('translated'), failed.length && t('translatedPartly')].filter(Boolean).join(' ')),
    done ? h('button', { type: 'button', class: 'link', onclick: () => { showEnglish = !showEnglish; pieces.forEach(paint); paintNotice(); } }, t(showEnglish ? 'showTranslation' : 'showOriginal')) : '',
    failed.length ? link(`https://translate.google.com/?${new URLSearchParams({ sl: 'en', tl: language().machine || lang(), text: missing, op: 'translate' })}`, null, t('googleTranslate')) : ''
  );
}
