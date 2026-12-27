import { h, icon } from '../lib/dom.js';
import { truncate } from '../lib/text.js';
import { lang, language, t } from '../i18n/index.js';
import { searchConditions } from '../services/search.js';
import { canListen, listen } from '../services/speech.js';

/* Search field with suggestions. `open(hit)` receives the chosen condition. */
export function searchBox(open) {
  let hits = []; let active = -1; let latest = 0; let timer;

  const input = h('input', {
    id: 'searchInput', type: 'search', role: 'combobox', autocomplete: 'off', 'aria-expanded': 'false',
    'aria-controls': 'searchList', 'aria-autocomplete': 'list', placeholder: t('searchHint')
  });
  const list = h('ul', { id: 'searchList', class: 'suggestions', role: 'listbox', 'aria-label': t('search'), hidden: true });
  const note = h('p', { class: 'search-note', role: 'status' });

  function show(next) {
    hits = next; active = -1;
    list.replaceChildren(...hits.map((hit, i) => h('li', {
      id: `hit${i}`, role: 'option', 'aria-selected': 'false',
      onmousedown: (e) => { e.preventDefault(); choose(hit); }
    },
    h('strong', null, hit.localName || hit.name),
    hit.localName && hit.name && h('span', { lang: 'en', dir: 'ltr' }, hit.name),
    lang() === 'en' && hit.description && h('span', null, truncate(hit.description, 110)))));
    list.hidden = !hits.length;
    input.setAttribute('aria-expanded', String(hits.length > 0));
    input.removeAttribute('aria-activedescendant');
  }
  function choose(hit) {
    latest += 1;
    show([]);
    note.textContent = '';
    open(hit);
  }
  async function run(text, openFirst) {
    latest += 1;
    const mine = latest;
    note.textContent = t('searching');
    try {
      const found = await searchConditions(text, lang());
      if (mine !== latest) return;
      note.textContent = found.length ? '' : t('noResults', { q: text });
      if (openFirst && found.length === 1) choose(found[0]); else show(found);
    } catch {
      if (mine !== latest) return;
      show([]);
      note.textContent = t('searchFailed');
    }
  }
  function move(step) {
    active = (active + step + hits.length) % hits.length;
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    list.children[active].scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', `hit${active}`);
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    latest += 1;
    const text = input.value.trim();
    // One Chinese character can already be a word, so the minimum depends on the language.
    if (text.length < (lang() === 'zh' ? 1 : 2)) { show([]); note.textContent = ''; return; }
    timer = setTimeout(() => run(text, false), 300);
  });
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || list.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(active < 0 ? 0 : -1); }
    else if (e.key === 'Escape') show([]);
  });
  input.addEventListener('blur', () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); });

  async function voice() {
    note.textContent = t('listening');
    try {
      input.value = await listen(language().speech);
      run(input.value, true);
    } catch { note.textContent = t('voiceFailed'); }
  }

  return h('form', {
    class: 'search', role: 'search', autocomplete: 'off',
    onsubmit: (e) => {
      e.preventDefault();
      clearTimeout(timer);
      if (active >= 0 && hits[active]) { choose(hits[active]); return; }
      const text = input.value.trim();
      if (text) run(text, true);
    }
  },
  h('label', { for: 'searchInput' }, t('searchLabel')),
  h('div', { class: 'search-row' }, input,
    canListen && h('button', { type: 'button', class: 'icon-button', 'aria-label': t('voice'), title: t('voice'), onclick: voice }, icon('mic')),
    h('button', { class: 'button' }, icon('search'), t('search')),
    list),
  note);
}
