/* One function per section of a condition page. Each returns the section's content. */
import { h, icon, link } from '../lib/dom.js';
import { firstSentences, truncate } from '../lib/text.js';
import { lang, language, t } from '../i18n/index.js';
import { activeLevel, isPlain } from '../state.js';
import { isAlzheimer, isDementia, popularFor } from '../data/popular.js';
import { condition, storedIntro, symptom } from '../services/library.js';
import { fetchIntro } from '../services/wikipedia.js';
import { registryUrl, searchTrials } from '../services/clinicalTrials.js';
import { openBoard, openInterpreterCard } from './dialogs.js';
import { barList } from './bars.js';
import { visitTools } from './shell.js';
import { translated } from './translated.js';

const empty = (text) => h('p', { class: 'empty' }, text);
const source = (...children) => h('p', { class: 'source' }, t('source'), ' ', ...children);
const bullets = (items, tag = 'ul', cls = 'bullets') => h(tag, { class: cls }, items.map((text) => h('li', null, text)));
const isHuman = () => ['es', 'zh', 'ar'].includes(lang()); // Languages with published HPO translations.
const symptomName = (tag, s) => translated(tag, null, s.text, s.id && { known: symptom(s.id, lang()), official: isHuman() });
const fact = (label, ...value) => h('div', null, h('dt', null, label), h('dd', null, ...value));
const commaList = (nodes) => nodes.flatMap((n, i) => (i ? [lang() === 'ar' ? '، ' : lang() === 'zh' ? '、' : ', ', n] : [n]));

/* The description from the database, longer for more advanced readers. */
function definition(d, count) {
  if (d.curated) return translated('p', { class: 'prose' }, d.overview[activeLevel()]);
  if (!d.definition) return h('p', { class: 'prose' }, t('story.noDefinition'));
  const known = condition(d.id, lang()).then((c) => c.text && firstSentences(c.text, count));
  return translated('p', { class: 'prose' }, firstSentences(d.definition, count), { known });
}

/* People reading for themselves get an introduction written by people: Alzheimer's text from
   this site, or Wikipedia in their language (Simple English for English readers). */
async function plainIntro(d) {
  if (d.curated && lang() === 'en') return null;
  const stored = await storedIntro(popularFor(d.name)?.key, lang());
  if (stored !== undefined) return stored;
  const wikis = lang() === 'en' ? ['simple', 'en'] : [language().wiki];
  for (const wiki of wikis) {
    const intro = await fetchIntro(d.name, wiki).catch(() => null);
    if (intro) return intro;
  }
  return null;
}

const PATTERNS = [[/autosomal dominant/i, 'dominant'], [/autosomal recessive/i, 'recessive'], [/x-linked recessive/i, 'xRecessive'], [/x-linked/i, 'x'], [/mitochondrial/i, 'mitochondrial']];
function inheritanceFact(d) {
  if (!d.inheritance.length) return null;
  const pattern = PATTERNS.find(([p]) => p.test(d.inheritance[0].text));
  const explain = pattern && activeLevel() !== 'grad_med';
  return fact(t('inheritance'), commaList(d.inheritance.map((i) => symptomName('span', i))), explain && h('p', { class: 'muted' }, t(`story.inherited.${pattern[1]}`)));
}

function overview(d) {
  if (!isPlain()) {
    const level = activeLevel();
    const depth = { middle_school: 1, high_school: 2, undergraduate: 4, grad_med: 99 }[level];
    const areas = (d.areas || []).slice(0, level === 'middle_school' ? 2 : 6);
    return [definition(d, depth), h('dl', { class: 'facts' },
      areas.length > 0 && fact(t('story.area'), commaList(areas.map((a) => translated('span', null, a.name)))),
      inheritanceFact(d),
      d.genes.length > 0 && fact(t('story.genes'), h('bdi', { dir: 'ltr' }, d.genes.slice(0, level === 'middle_school' ? 3 : 5).map((g) => g.symbol).join(', ')),
        level === 'middle_school' && h('p', { class: 'muted' }, t('story.geneIs'))),
      level === 'grad_med' && d.id && fact(t('story.id'), h('bdi', { dir: 'ltr' }, d.id))),
    d.id && source(link(`https://platform.opentargets.org/disease/${encodeURIComponent(d.id)}`, null, 'Open Targets'))];
  }
  if (isAlzheimer(d.name)) return h('p', { class: 'prose' }, t('alzheimer.about'));
  const box = h('div', { 'aria-busy': 'true' }, h('p', { class: 'prose muted' }, t('loading')));
  plainIntro(d).then((intro) => {
    box.removeAttribute('aria-busy');
    if (intro) {
      box.replaceChildren(h('p', { class: 'prose' }, intro.text),
        source(link(intro.url, null, t('fromWikipedia', { title: intro.title })), ' CC BY-SA. ', !intro.exact && t('broader')));
      return;
    }
    box.replaceChildren(definition(d, 2));
  });
  return box;
}

function symptoms(d) {
  const plain = isPlain();
  if (plain && isAlzheimer(d.name)) return [bullets(t('alzheimer.signs')), h('p', { class: 'muted' }, t('symptomsNote'))];
  if (d.errors.symptoms) return empty(t('partMissing'));
  if (!d.symptoms.length) return empty(t('noneListed'));
  const shown = plain ? d.symptoms.slice(0, 8) : d.symptoms;
  const total = d.symptomTotal || shown.length;
  return [
    !plain && (d.curated ? translated('p', { class: 'prose' }, d.symptomsSummary[activeLevel()]) : h('p', null, t('story.symptomsIntro'))),
    h('ul', { class: 'symptoms' }, shown.map((s) => {
      const label = s.tier ? t(`evidenceTypes.${s.tier}`) : t('freq')[String(s.label).toLowerCase()] || s.label;
      return h('li', null, symptomName('span', s), label && !(plain && s.tier) && h('span', { class: 'badge' }, label));
    })),
    plain && h('p', { class: 'muted' }, t('symptomsNote')),
    total > shown.length && h('p', { class: 'source' }, t('showingOf', { a: shown.length, b: total }))
  ];
}

function next(d) {
  const dementia = isDementia(d.name);
  return [
    h('div', { class: 'urgent' }, icon('alert'), h('div', null, h('h3', null, t('urgentTitle')), bullets(t('urgent')), dementia && h('p', null, t('confusion')))),
    bullets([...(dementia ? t('alzheimer.steps') : []), ...t('steps')], 'ol', 'steps')
  ];
}

const caring = (d) => bullets([...(isDementia(d.name) ? t('alzheimer.caring') : []), ...t('caring')]);
const visit = () => visitTools(openInterpreterCard, openBoard);

/* Protein names stay as scientists write them everywhere; what the medicine does is translated. */
function mechanism(m) {
  if (lang() === 'en' || !m.target) return translated('p', null, m.english);
  return h('p', null, t(`story.action.${m.kind}`), ': ', h('bdi', { lang: 'en', dir: 'ltr' }, m.target));
}

function medicineTable(rows, lastCell) {
  return h('div', { class: 'scroll', tabindex: '0', role: 'group', 'aria-label': t('medicine') }, h('table', null,
    h('thead', null, h('tr', null, ['medicine', 'howItWorks', 'status'].map((k) => h('th', { scope: 'col' }, t(k))))),
    h('tbody', null, rows.map((r) => h('tr', null, r.describes ? translated('th', { scope: 'row' }, r.name) : h('th', { scope: 'row', lang: 'en' }, r.name),
      r.how.length ? h('td', null, r.how.map(mechanism)) : h('td', { class: 'muted' }, t('mechMissing')),
      h('td', null, lastCell(r)))))));
}

function stageLabel(label) {
  const phase = label.match(/^Phase (\d(?:\/\d)?)$/);
  if (phase) return t('stage.phase', { n: phase[1] });
  const known = { Approved: 'statusApproved', 'Early phase 1': 'stage.early', Preclinical: 'stage.preclinical', 'Stage not listed': 'stage.unknown', Unknown: 'stage.unknown', Ind: 'stage.ind' }[label];
  return known ? t(known) : label;
}

function treatments(d) {
  if (d.errors.drugs) return empty(t('partMissing'));
  const openTargets = d.generated && source('Open Targets');
  if (isPlain()) {
    const names = d.approvedNames || d.current.map((m) => m.name);
    const shown = names.slice(0, 24);
    return shown.length
      ? [h('p', null, t('treatmentsPlain')), h('ul', { class: 'medicines', lang: 'en', dir: 'ltr' }, shown.map((name) => h('li', null, name))),
        names.length > shown.length && h('p', { class: 'source' }, t('showingOf', { a: shown.length, b: names.length })), openTargets]
      : [empty(t('noneListed')), openTargets];
  }
  const stages = d.drugStats?.byStage || {};
  const more = (shown, total) => total > shown && h('p', { class: 'source' }, t('showingOf', { a: shown, b: total }));
  return [
    Object.keys(stages).length > 0 && [h('h3', null, t('pipeline')), barList(Object.entries(stages)
      .sort((a, b) => b[1].rank - a[1].rank).map(([label, s]) => ({ label: stageLabel(label), value: s.n, text: String(s.n) })))],
    h('h3', null, t('approved')),
    d.current.length ? medicineTable(d.current, (r) => (r.year ? `${t('statusApproved')} ${r.year}` : t('statusApproved'))) : empty(t('noneListed')),
    more(d.current.length, d.approvedTotal),
    h('div', { class: 'testing' }, h('h3', null, t('investigational')), h('p', null, t('investigationalText')),
      d.emerging.length ? medicineTable(d.emerging, (r) => (stageLabel(r.stage) === r.stage && lang() !== 'en' ? translated('span', null, r.stage) : stageLabel(r.stage))) : empty(t('noneListed')),
      more(d.emerging.length, d.investigationalTotal)),
    openTargets
  ];
}

function genetics(d) {
  if (d.errors.genes) return empty(t('partMissing'));
  if (!d.genes.length) return empty(t('noneListed'));
  const clinvar = (g) => link(`https://www.ncbi.nlm.nih.gov/clinvar/?term=${encodeURIComponent(`${g.symbol}[gene]`)}`, null, t('clinvar'));
  if (d.generated) {
    return [h('p', null, t('genesIntro')), h('h3', null, t('score')),
      barList(d.genes.map((g) => ({
        label: g.symbol, detail: g.name, value: g.score, max: 1, text: g.score.toFixed(2),
        extra: [h('span', null, t(`evidenceTypes.${g.label}`)), clinvar(g)]
      }))), source('Open Targets')];
  }
  return d.genes.map((g) => h('dl', { class: 'gene' },
    h('div', null, h('dt', null, t('gene')), h('dd', null, h('strong', null, g.symbol))),
    h('div', null, h('dt', null, t('inheritance')), translated('dd', null, g.inheritance)),
    h('div', null, h('dt', null, t('penetrance')), translated('dd', null, g.penetrance)),
    h('div', null, h('dt', null, t('variants')), h('dd', null, commaList(g.variants.map((v) => translated('span', null, v))))),
    h('div', null, h('dt', null, t('evidence')), h('dd', null, clinvar(g)))));
}

function design(d) {
  if (d.errors.drugs) return empty(t('partMissing'));
  if (d.curated) {
    return h('div', { class: 'cards' }, d.engineering.map((e) => h('article', { class: 'card' },
      translated('h3', null, e.title), translated('p', null, e.body[activeLevel()]))));
  }
  const { total, approvedN, byType } = d.drugStats;
  if (!total) return empty(t('noneListed'));
  const types = {};
  Object.entries(byType).forEach(([type, n]) => { const key = type in t('story.type') ? type : 'other'; types[key] = (types[key] || 0) + n; });
  const targets = [...new Set(d.mechRows.map((m) => m.targetName).filter(Boolean))].slice(0, activeLevel() === 'middle_school' ? 5 : 12);
  return [h('p', null, t('story.counts', { a: total, b: approvedN })),
    h('h3', null, t('story.types')),
    barList(Object.entries(types).sort((a, b) => b[1] - a[1]).map(([type, n]) => ({ label: t('story.type')[type], value: n, text: String(n) }))),
    targets.length > 0 && [h('h3', null, t('story.targets')), h('ul', { class: 'bullets', lang: 'en', dir: 'ltr' }, targets.map((name) => h('li', null, name)))]];
}

/* ---------- research studies ---------- */
const STATUSES = ['', 'RECRUITING', 'NOT_YET_RECRUITING', 'ACTIVE_NOT_RECRUITING', 'COMPLETED'];
const OPEN = new Set(['RECRUITING', 'NOT_YET_RECRUITING', 'ENROLLING_BY_INVITATION']);

function age(text) {
  const [, n, unit] = text.match(/^(\d+) (Year|Month)s?$/) || [];
  return n ? t(unit === 'Year' ? 'yearUnit' : 'monthUnit', { n }) : text;
}
function ages({ minAge, maxAge }) {
  const values = { a: age(minAge), b: age(maxAge) };
  const kind = minAge && maxAge ? 'ageRange' : minAge ? 'ageFrom' : maxAge ? 'ageTo' : 'ageAny';
  return t('ages', { a: t(kind, values) });
}
const phases = (s) => s.phases.filter((p) => p !== 'NA').map((p) => (p === 'EARLY_PHASE1' ? t('stage.early') : t('stage.phase', { n: p.replace('PHASE', '') }))).join(' / ');

const studyCard = (s) => h('article', { class: 'card' },
  h('p', { class: 'card-top' }, h('span', { class: `badge ${OPEN.has(s.status) ? 'good' : ''}` }, t('trialStatus')[s.status] || s.status), h('span', null, s.id)),
  translated('h3', null, s.title),
  h('p', { class: 'muted' }, [phases(s), ages(s), t('sexOnly')[s.sex]].filter(Boolean).join(' · ')),
  h('p', { class: 'muted', lang: 'en', dir: 'ltr' }, s.sponsor),
  s.id && link(`https://clinicaltrials.gov/study/${encodeURIComponent(s.id)}`, null, t('viewStudy')));

function trials(d) {
  let status = isPlain() ? 'RECRUITING' : '';
  let token = null; let shown = 0; let latest = 0;
  const grid = h('div', { class: 'cards' });
  const count = h('p', { class: 'source', role: 'status' });
  const more = h('button', { type: 'button', class: 'button quiet', hidden: true, onclick: () => load(true) }, t('more'));

  async function load(append) {
    latest += 1;
    const mine = latest;
    more.disabled = true;
    if (!append) { shown = 0; token = null; more.hidden = true; count.textContent = ''; grid.replaceChildren(empty(t('loading'))); }
    try {
      const page = await searchTrials({ term: d.trialTerm, status, pageToken: token });
      if (mine !== latest) return;
      const cards = page.studies.map(studyCard);
      if (append) grid.append(...cards); else grid.replaceChildren(...(cards.length ? cards : [empty(t('trialsNone'))]));
      shown += cards.length;
      token = page.nextPageToken;
      if (typeof page.total === 'number' && !append) load.total = page.total;
      count.textContent = shown ? t('showingOf', { a: shown, b: Math.max(load.total || 0, shown) }) : '';
      more.hidden = !token;
    } catch {
      if (mine !== latest) return;
      if (!append) grid.replaceChildren(empty(t('partMissing')));
      else count.textContent = t('partMissing');
    }
    more.disabled = false;
  }
  const filters = h('div', { class: 'chips', role: 'group', 'aria-label': t('filterStatus') }, STATUSES.map((value) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(value === status),
    onclick: (e) => {
      status = value;
      [...filters.children].forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      load(false);
    }
  }, t('trialStatus')[value])));
  load(false);
  return [h('p', null, t('trialsIntro')), filters, count, grid, h('div', { class: 'actions' }, more, link(registryUrl(d.trialTerm), null, t('registry')))];
}

function timeline(d) {
  if (d.errors.papers) return empty(t('partMissing'));
  if (!d.timeline.length) return empty(t('noneListed'));
  if (d.curated) {
    return h('ol', { class: 'timeline' }, d.timeline.map((e) => h('li', null, h('span', { class: 'year' }, e.year),
      h('div', null, translated('h3', null, e.title), translated('p', null, e.summary[activeLevel()])))));
  }
  const advanced = ['undergraduate', 'grad_med'].includes(activeLevel());
  return [h('p', null, t('timelineIntro')), h('ol', { class: 'timeline' }, d.timeline.map((e) => h('li', null,
    h('span', { class: 'year' }, e.year),
    h('div', null,
      translated('h3', null, e.title),
      lang() !== 'en' && h('p', { class: 'muted', lang: 'en', dir: 'ltr' }, e.title),
      advanced && e.authors && h('p', { class: 'muted', lang: 'en', dir: 'ltr' }, truncate(e.authors, 90)),
      h('p', null, [t('story.published', { journal: e.journal, year: e.year }), e.citations > 0 && t('story.cited', { n: e.citations }), e.earliest && t('story.earliest')].filter(Boolean).join(' ')),
      e.url && link(e.url, null, t('readPaper'))))))];
}

function help(d) {
  const contacts = [
    isDementia(d.name) && ['alz', '1-800-272-3900'],
    isDementia(d.name) && ['elder', '1-800-677-1116'],
    (popularFor(d.name)?.rare ?? !isDementia(d.name)) && ['rare', '1-888-205-2311'],
    ['local', '211'],
    ['medline', null, 'https://medlineplus.gov/languages/languages.html']
  ].filter(Boolean);
  return [h('ul', { class: 'contacts' }, contacts.map(([key, phone, url]) => {
    const [name, text] = t(`help.${key}`);
    return h('li', null, h('div', null, h('strong', null, name), h('span', null, text)),
      phone ? h('a', { class: 'button', href: `tel:${phone.replace(/-/g, '')}` }, icon('phone'), h('bdi', { dir: 'ltr' }, phone)) : link(url, { class: 'button quiet' }, 'medlineplus.gov'));
  })), h('p', { class: 'source' }, t('helpUS'))];
}

const BUILDERS = { overview, symptoms, next, visit, caring, treatments, genetics, design, trials, timeline, help };

/* What each kind of reader sees, in order. */
export const SECTIONS_FOR = {
  patient: ['overview', 'symptoms', 'next', 'visit', 'treatments', 'help'],
  caregiver: ['overview', 'symptoms', 'next', 'caring', 'visit', 'treatments', 'trials', 'help'],
  student: ['overview', 'symptoms', 'genetics', 'design', 'treatments', 'timeline', 'trials'],
  professional: ['overview', 'genetics', 'design', 'treatments', 'trials', 'symptoms', 'timeline']
};
export const READ_ALOUD = new Set(['overview', 'symptoms', 'next', 'caring', 'treatments']);
export const buildSection = (id, disease) => BUILDERS[id](disease);
