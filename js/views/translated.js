/* English database text shown in the reader's language. The English appears at once, and the
   translation replaces it when it arrives. The notice says when a computer translated it. */
import { $, h, link } from '../lib/dom.js';
import { lang, language, t } from '../i18n/index.js';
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

/* Fills `node` with `english`, translated when the reader uses another language. */
export function translatedInto(node, english) {
  node.textContent = english;
  if (lang() === 'en' || !english) return node;
  const piece = { node, english, translation: null, failed: false };
  pieces.push(piece);
  paint(piece);
  const mine = pieces;
  translate(english, language().machine || lang())
    .then((text) => { piece.translation = text; })
    .catch(() => { piece.failed = true; })
    .finally(() => {
      if (mine !== pieces) return; // The page has been redrawn since.
      paint(piece);
      paintNotice();
    });
  return node;
}

export const translated = (tag, attrs, english) => translatedInto(h(tag, attrs), english);

export function paintNotice() {
  const box = $('#translationNotice');
  if (!box) return;
  const done = pieces.some((p) => p.translation);
  const failed = pieces.filter((p) => p.failed);
  box.hidden = !done && !failed.length;
  const missing = failed.map((p) => p.english).join('\n').slice(0, 1500);
  box.replaceChildren(
    h('p', null, [done && t('translated'), failed.length && t('translatedPartly')].filter(Boolean).join(' ')),
    done ? h('button', { type: 'button', class: 'link', onclick: () => { showEnglish = !showEnglish; pieces.forEach(paint); paintNotice(); } }, t(showEnglish ? 'showTranslation' : 'showOriginal')) : '',
    failed.length ? link(`https://translate.google.com/?${new URLSearchParams({ sl: 'en', tl: language().machine || lang(), text: missing, op: 'translate' })}`, null, t('googleTranslate')) : ''
  );
}
