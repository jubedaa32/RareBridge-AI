import { h } from '../lib/dom.js';
import { LANGUAGES, t } from '../i18n/index.js';
import { AUDIENCES, state } from '../state.js';
import { POPULAR } from '../data/popular.js';
import { openBoard, openInterpreterCard } from './dialogs.js';
import { searchBox } from './searchBox.js';
import { visitTools } from './shell.js';

export function homeView({ change, open, openQuery }) {
  document.title = `RareBridge AI | ${t('heroTitle')}`;
  return [
    h('section', { class: 'hero' }, h('div', { class: 'wrap' },
      h('div', { class: 'language-chips', role: 'group', 'aria-label': 'Language' }, Object.entries(LANGUAGES).map(([code, l]) => h('button', {
        type: 'button', id: `lang-${code}`, lang: l.html || code, 'aria-pressed': String(code === state.lang), onclick: () => change({ lang: code })
      }, l.name))),
      h('h1', { tabindex: '-1' }, t('heroTitle')),
      h('p', { class: 'lede' }, t('heroText')),
      searchBox(open))),
    h('section', { class: 'band' }, h('div', { class: 'wrap' },
      h('h2', null, t('who')),
      h('div', { class: 'audiences' }, AUDIENCES.map((a) => h('button', {
        type: 'button', class: 'audience', id: `who-${a}`, 'aria-pressed': String(a === state.audience), onclick: () => change({ audience: a })
      }, h('strong', null, t(`audience.${a}`)), h('span', null, t(`audienceText.${a}`))))))),
    h('section', { class: 'band tinted' }, h('div', { class: 'wrap' },
      h('h2', null, t('popular')),
      h('div', { class: 'popular' }, POPULAR.map((p) => h('a', {
        href: `?q=${encodeURIComponent(p.query)}`, onclick: (e) => { e.preventDefault(); openQuery(p.query); }
      }, t(`conditions.${p.key}`)))))),
    h('section', { class: 'band' }, h('div', { class: 'wrap' },
      h('h2', null, t('toolsTitle')), h('p', { class: 'intro' }, t('toolsText')),
      visitTools(openInterpreterCard, openBoard)))
  ];
}
