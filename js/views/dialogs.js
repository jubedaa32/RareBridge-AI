import { h, icon } from '../lib/dom.js';
import { language, t, tEnglish } from '../i18n/index.js';
import { CORRECTION_ENDPOINT } from '../config.js';
import { canSpeak, loadRecordings, speak, stopSpeaking } from '../services/speech.js';

function openDialog(title, ...content) {
  loadRecordings('en');
  const dialog = h('dialog', { 'aria-labelledby': 'dialogTitle' },
    h('div', { class: 'dialog-head' },
      h('h2', { id: 'dialogTitle' }, title),
      h('button', { type: 'button', class: 'button quiet', onclick: () => dialog.close() }, t('close'))),
    content);
  dialog.addEventListener('close', () => { stopSpeaking(); dialog.remove(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

const printButton = () => h('button', { type: 'button', class: 'button quiet', onclick: () => window.print() }, icon('print'), t('print'));
const sayButton = (text) => canSpeak && h('button', { type: 'button', class: 'button', onclick: () => speak(text(), 'en', () => {}) }, icon('sound'), t('speakEnglish'));

/* A card to hold up at a front desk: large English for staff, the reader's language below. */
export function openInterpreterCard() {
  const { name, english, dialects, dir = 'ltr', card: ownCard } = language();
  const card = h('div', { class: 'show-card' });
  let spoken = '';
  function draw(own, inEnglish) {
    spoken = ownCard || tEnglish('card', { language: inEnglish });
    card.replaceChildren(
      h('p', { class: 'show-english', lang: 'en', dir: 'ltr' }, spoken),
      ownCard ? '' : h('p', { class: 'show-own', dir }, t('card', { language: own })));
  }
  const choices = dialects || [[name, english]];
  draw(...choices[0]);
  openDialog(t('interpreter'),
    choices.length > 1 && h('div', { class: 'chips' }, choices.map(([own, inEnglish], i) => h('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(i === 0),
      onclick: (e) => {
        [...e.currentTarget.parentNode.children].forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        draw(own, inEnglish);
      }
    }, own))),
    card,
    h('div', { class: 'actions' }, sayButton(() => [spoken]), printButton()));
}

/* The reader taps sentences in their language, and the doctor gets them in English. */
export function openBoard() {
  const chosen = new Set();
  const groups = {
    feel: ['pain', 'dizzy', 'breath', 'forget', 'sleep', 'sad'],
    know: ['fell', 'meds', 'allergy', 'alone'],
    ask: ['simple', 'write', 'forWhat', 'side', 'next', 'family']
  };
  const area = h('div');
  const english = (key) => tEnglish(`phrases.${key}`);

  function choose() {
    const message = h('p', { class: 'form-message', role: 'status' });
    area.replaceChildren(
      h('p', null, t('boardIntro')),
      ...Object.entries(groups).map(([group, keys]) => h('fieldset', null,
        h('legend', null, t(`phraseGroups.${group}`)),
        h('div', { class: 'phrases' }, keys.map((key) => h('button', {
          type: 'button', class: 'phrase', 'aria-pressed': String(chosen.has(key)),
          onclick: (e) => {
            if (!chosen.delete(key)) chosen.add(key);
            e.currentTarget.setAttribute('aria-pressed', String(chosen.has(key)));
          }
        }, icon('check'), h('span', null, t(`phrases.${key}`))))))),
      h('div', { class: 'actions sticky' }, h('button', {
        type: 'button', class: 'button',
        onclick: () => { if (chosen.size) show(); else message.textContent = t('boardEmpty'); }
      }, t('boardShow')), message));
  }
  function show() {
    area.replaceChildren(
      h('ol', { class: 'show-card' }, [...chosen].map((key) => h('li', null,
        h('span', { class: 'show-english', lang: 'en', dir: 'ltr' }, english(key)),
        language().english !== 'English' && h('span', { class: 'show-own' }, t(`phrases.${key}`))))),
      h('div', { class: 'actions' }, sayButton(() => [...chosen].map(english)), printButton(),
        h('button', { type: 'button', class: 'button quiet', onclick: choose }, t('boardBack'))));
    area.parentNode.scrollTop = 0;
  }
  choose();
  openDialog(t('board'), area);
}

export function openCorrection(disease, sectionIds) {
  const field = (id, label, control) => h('label', { class: 'field', for: id }, h('span', null, label), control);
  const section = h('select', { id: 'correctionSection' }, sectionIds.map((id) => h('option', { value: tEnglish(`sections.${id}`) }, t(`sections.${id}`))));
  const issue = h('textarea', { id: 'correctionText', rows: 4, required: true });
  const source = h('input', { id: 'correctionSource', type: 'text' });
  const message = h('p', { class: 'form-message', role: 'status' });

  async function submit(e) {
    e.preventDefault();
    if (!CORRECTION_ENDPOINT) { message.textContent = t('notConnected'); return; }
    try {
      const res = await fetch(CORRECTION_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ disease, section: section.value, issue: issue.value, source: source.value, language: language().english })
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      form.reset();
      message.textContent = t('sent');
    } catch {
      message.textContent = t('notSent');
    }
  }
  const form = h('form', { onsubmit: submit },
    sectionIds.length > 0 && field('correctionSection', t('section'), section),
    field('correctionText', t('correctionWhat'), issue),
    field('correctionSource', t('correctionSource'), source),
    message,
    h('div', { class: 'actions' }, h('button', { class: 'button' }, t('send'))));
  openDialog(t('correction'), form);
}
