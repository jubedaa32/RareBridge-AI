import { $, h } from './lib/dom.js';
import { sameCondition } from './lib/text.js';
import { setLanguage, t } from './i18n/index.js';
import { loadState, saveState, state } from './state.js';
import { FABRY } from './data/fabry.js';
import { isAlzheimer } from './data/popular.js';
import { assemble } from './model/disease.js';
import { fetchDisease, searchDiseases } from './services/openTargets.js';
import { loadRecordings, stopSpeaking } from './services/speech.js';
import { openCorrection } from './views/dialogs.js';
import { diseaseView } from './views/disease.js';
import { homeView } from './views/home.js';
import { SECTIONS_FOR } from './views/sections.js';
import { paintDocument, renderFooter, renderHeader } from './views/shell.js';
import { paintNotice, resetTranslations } from './views/translated.js';

const main = $('#main');
let page = { kind: 'home' };
let latest = 0;
let routed = null; // The address the current page was drawn for.
const localNames = new Map(); // Names the reader searched with, kept for the page title.

/* ---------- drawing ---------- */
function content() {
  if (page.kind === 'disease') return diseaseView(page.disease, { change });
  if (page.kind === 'loading') return [h('div', { class: 'wrap' }, h('p', { class: 'empty', role: 'status' }, t('loading')))];
  if (page.kind === 'error') {
    return [h('div', { class: 'wrap' }, h('div', { class: 'empty', role: 'alert' }, h('p', null, page.notFound ? t('noResults', { q: page.query }) : t('loadFailed')),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'button', onclick: route }, t('retry')), h('a', { class: 'button quiet', href: './', onclick: goHome }, t('newSearch')))))];
  }
  return homeView({ change, open, openQuery });
}

function draw() {
  stopSpeaking();
  resetTranslations();
  paintDocument();
  renderHeader({ change, home: goHome });
  main.replaceChildren(...content().flat(Infinity).filter(Boolean));
  paintNotice();
  renderFooter(() => (page.kind === 'disease'
    ? openCorrection(page.disease.name, SECTIONS_FOR[state.audience]) : openCorrection('', [])));
}

function show(next) {
  page = next;
  draw();
  window.scrollTo(0, 0);
  if (page.kind === 'disease') $('h1', main)?.focus({ preventScroll: true });
}

/* ---------- the reader's choices ---------- */
async function change(changes) {
  const focused = document.activeElement?.id;
  const dataSize = document.activeElement?.dataset?.size;
  if (changes.lang) {
    try { await setLanguage(changes.lang); } catch { draw(); return; }
  }
  saveState(changes);
  // An explicit choice replaces the one that came with a shared link.
  const url = new URL(location.href);
  ['lang', 'for', 'level'].forEach((key) => url.searchParams.delete(key));
  history.replaceState(null, '', url);
  routed = location.search;
  if (Object.keys(changes).join() === 'size') {
    paintDocument();
    renderHeader({ change, home: goHome });
  } else {
    const y = window.scrollY;
    draw();
    window.scrollTo(0, y);
  }
  const target = focused ? document.getElementById(focused) : dataSize && $(`[data-size="${dataSize}"]`, $('#header'));
  target?.focus({ preventScroll: true });
}

/* ---------- moving between pages ---------- */
function go(search) {
  history.pushState(null, '', search || location.pathname);
  route();
}
function open(hit) {
  if (hit.localName) localNames.set(hit.id, { lang: state.lang, name: hit.localName });
  go(`?disease=${encodeURIComponent(hit.id)}`);
}
const openQuery = (query) => go(`?q=${encodeURIComponent(query)}`);
function goHome(e) { e.preventDefault(); go(''); }

async function findByName(query) {
  if (sameCondition(query, FABRY.name)) return FABRY;
  try {
    const hits = await searchDiseases(query);
    const hit = hits.find((x) => sameCondition(x.name, query)) || hits[0];
    return hit ? await fetchDisease(hit.id) : null;
  } catch (error) {
    // The guidance for Alzheimer's is part of this site, so it still works without the database.
    if (isAlzheimer(query)) return assemble({ disease: { id: '', name: query } }, null, null, null, null, null);
    throw error;
  }
}

async function route() {
  latest += 1;
  const mine = latest;
  routed = location.search;
  const params = new URLSearchParams(location.search);
  const id = params.get('disease');
  const query = params.get('q');
  if (!id && !query) { show({ kind: 'home' }); return; }
  show({ kind: 'loading' });
  let next;
  try {
    const found = await (id ? fetchDisease(id) : findByName(query));
    const local = found && localNames.get(found.id);
    next = found ? { kind: 'disease', disease: { ...found, localName: local?.lang === state.lang ? local.name : null } } : { kind: 'error', notFound: true, query };
  } catch {
    next = { kind: 'error' };
  }
  if (mine === latest) show(next);
}

window.addEventListener('popstate', () => {
  // Jumping to a section also fires popstate; the page itself has not changed then.
  if (routed !== location.search) route();
});

async function start() {
  loadState();
  loadRecordings('en'); // The visit tools speak English in every language.
  try { await setLanguage(state.lang); } catch { state.lang = 'en'; }
  await route();
}
start();
