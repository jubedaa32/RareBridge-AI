/* Header, footer and controls that appear on every page. */
import { $, h, icon } from '../lib/dom.js';
import { LANGUAGES, language, t } from '../i18n/index.js';
import { AUDIENCES, LEVELS, SIZES, state } from '../state.js';

export function paintDocument() {
  const { html = state.lang, dir = 'ltr' } = language();
  Object.assign(document.documentElement, { lang: html, dir });
  document.documentElement.dataset.size = state.size;
}

export function renderHeader({ change, home }) {
  const languages = h('select', { id: 'languageSelect', 'aria-label': `${t('language')} / Language`, onchange: (e) => change({ lang: e.target.value }) },
    Object.entries(LANGUAGES).map(([code, l]) => h('option', { value: code, selected: code === state.lang }, l.name)));
  const sizes = h('div', { class: 'sizes', role: 'group', 'aria-label': t('textSize') }, SIZES.map((size, i) => {
    const label = t(['sizeNormal', 'sizeLarge', 'sizeLargest'][i]);
    return h('button', { type: 'button', 'aria-label': label, title: label, 'aria-pressed': String(size === state.size), 'data-size': size, onclick: () => change({ size }) }, 'A');
  }));
  $('#skip').textContent = t('skip');
  $('#header').replaceChildren(h('div', { class: 'wrap' },
    h('a', { class: 'brand', href: './', onclick: home }, h('img', { src: 'assets/logo.svg', alt: '', width: 32, height: 32 }), 'RareBridge AI'),
    h('div', { class: 'header-tools' }, sizes, h('div', { class: 'language' }, icon('globe'), languages))));
}

export function renderFooter(correct) {
  $('#footer').replaceChildren(h('div', { class: 'wrap' },
    h('p', null, h('strong', null, t('disclaimer'))),
    h('p', null, t('privacy')),
    h('button', { type: 'button', class: 'button outline', onclick: correct }, t('correction'))));
}

/* A row of choices where exactly one is selected. */
export function choiceRow(id, label, options, selected, pick) {
  return h('fieldset', { class: 'choice-row', id }, h('legend', null, label),
    h('div', { class: 'chips' }, options.map(([value, text]) => h('button', {
      type: 'button', class: 'chip', id: `${id}-${value}`, 'aria-pressed': String(value === selected), onclick: () => pick(value)
    }, text))));
}
export const audienceRow = (change) => choiceRow('audience', t('readingFor'), AUDIENCES.map((a) => [a, t(`audience.${a}`)]), state.audience, (audience) => change({ audience }));
export const levelRow = (change) => choiceRow('level', t('level'), LEVELS.map((l) => [l, t(`levels.${l}`)]), state.level, (level) => change({ level }));

export function visitTools(openCard, openBoard) {
  const tool = (name, key, open) => h('button', { type: 'button', class: 'tool', onclick: open }, icon(name),
    h('span', null, h('strong', null, t(key)), h('span', null, t(`${key}Text`))));
  return h('div', { class: 'tools' }, tool('card', 'interpreter', openCard), tool('chat', 'board', openBoard));
}
