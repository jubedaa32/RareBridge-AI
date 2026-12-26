/* Turns raw database records into the page model the views render. */
import { cap, nice, norm } from '../lib/text.js';
import { genOverview, genSymptoms, genTherapy, genTimelineEvents } from './narrative.js';

export function stageInfo(raw) {
  const s = String(raw || '').toUpperCase();
  if (/WITHDRAWN/.test(s)) return { kind: 'withdrawn', label: 'Withdrawn', rank: -1 };
  if (/APPROV/.test(s) || /PHASE[_ ]?4/.test(s)) return { kind: 'approved', label: 'Approved', rank: 9 };
  if (/EARLY/.test(s)) return { kind: 'trial', label: 'Early phase 1', rank: 0.5 };
  const m = s.match(/PHASE[_ ]?(\d)(?:[_\/ ]+(\d))?/);
  if (m) return { kind: 'trial', label: `Phase ${  m[1]  }${m[2] ? `/${  m[2]}` : ''}`, rank: parseInt(m[2] || m[1], 10) };
  if (/PRECLIN/.test(s)) return { kind: 'trial', label: 'Preclinical', rank: 0 };
  const t = s.replace(/_/g, ' ').toLowerCase();
  return { kind: 'trial', label: t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Stage not listed', rank: 0 };
}
/* Names worth showing to patients: no radioactive scan tracers, and no salt forms
   ("Donepezil hydrochloride") of a medicine that is already listed. */
export function patientMedicines(names) {
  const isTracer = (name) => /\b(f|c|n|o|ga|cu|tc|in|i|zr)[ -]?(18|11|13|15|68|64|99m?|111|12[345]|89)\b/i.test(name);
  return names.filter((name) => !isTracer(name) && !names.some((other) => name.startsWith(`${other} `)));
}

export function freqRank(l) {
  l = String(l || '').toLowerCase();
  if (/obligate/.test(l)) return 6;
  if (/very frequent/.test(l)) return 5;
  if (/^frequent/.test(l)) return 4;
  if (/occasional/.test(l)) return 3;
  if (/very rare/.test(l)) return 2;
  return 0;
}
/* Builds a page model from the database records. Any record that failed to load
   is flagged in d.errors so the page says so instead of showing an empty section. */
export function assemble(core, phen, genes, drugs, mech, papers) {
  const c = core.disease;
  const d = { generated: true, source: 'generated', id: c.id, name: c.name, title: cap(c.name), trialTerm: c.name, lastReviewed: null, errors: {}, definition: c.description || null };

  const syn = [];
  (c.synonyms || []).forEach((s) => {
    if (/exact/i.test(s.relation || '')) (s.terms || []).forEach((t) => { if (t && norm(t) !== norm(c.name) && syn.indexOf(t) < 0) syn.push(t); });
  });
  d.aliases = syn.slice(0, 4);
  d.areas = (c.therapeuticAreas || []).map((x) => { return x.name; }).filter(Boolean);

  d.symptoms = []; d.symptomTotal = 0; d.symptomsMore = false; d.inheritance = null;
  const rows = phen && phen.disease && phen.disease.phenotypes && phen.disease.phenotypes.rows;
  if (!rows) { d.errors.symptoms = true; } else {
    const inh = [], sx = [], seenS = {};
    rows.forEach((r) => {
      const name = r.phenotypeHPO && r.phenotypeHPO.name;
      if (!name) return;
      const ev = r.evidence || [];
      if (ev.some((e) => { return e.aspect === 'I'; })) { if (inh.indexOf(name) < 0) inh.push(name); return; }
      if (ev.length && ev.every((e) => { return e.qualifierNot; })) return;
      let freq = '';
      ev.forEach((e) => { if (!freq && e.frequencyHPO && e.frequencyHPO.name) freq = e.frequencyHPO.name; });
      if (/excluded/i.test(freq)) return;
      if (ev.length && ev.every((e) => { return e.aspect === 'C'; })) return;
      if (seenS[name]) return;
      seenS[name] = true;
      sx.push({ text: name, label: freq, rank: freqRank(freq), order: sx.length });
    });
    sx.sort((a, b) => { return b.rank - a.rank || a.order - b.order; });
    d.symptomTotal = sx.length;
    d.symptomsMore = sx.length > 12;
    d.symptoms = sx.slice(0, 12);
    d.inheritance = inh.length ? inh.slice(0, 2).join(' and ') : null;
  }

  d.genes = [];
  const grows = genes && genes.disease && genes.disease.associatedTargets && genes.disease.associatedTargets.rows;
  if (!grows) { d.errors.genes = true; } else {
    d.genes = grows.map((r) => {
      const genetic = (r.datatypeScores || []).some((x) => { return x.id === 'genetic_association' && x.score > 0; });
      return { symbol: r.target.approvedSymbol, name: r.target.approvedName, score: r.score, label: genetic ? 'Genetic evidence' : 'Other evidence', inheritance: d.inheritance, clinvar: true };
    });
  }

  d.current = []; d.emerging = []; d.approvedTotal = 0; d.investigationalTotal = 0; d.drugStats = null; d.mechRows = [];
  const drows = drugs && drugs.disease && drugs.disease.drugAndClinicalCandidates && drugs.disease.drugAndClinicalCandidates.rows;
  if (!drows) { d.errors.drugs = true; } else {
    const byId = {}, list = [];
    drows.forEach((r) => {
      if (!r.drug || byId[r.drug.id]) return;
      const info = stageInfo(r.maxClinicalStage);
      if (info.kind === 'withdrawn') return;
      const e = { id: r.drug.id, name: nice(r.drug.name), type: String(r.drug.drugType || 'unknown').toLowerCase(), stage: info };
      byId[e.id] = e; list.push(e);
    });
    const approved = list.filter((e) => { return e.stage.kind === 'approved'; }).sort((a, b) => { return a.name.localeCompare(b.name); });
    const trials = list.filter((e) => { return e.stage.kind === 'trial'; }).sort((a, b) => { return b.stage.rank - a.stage.rank || a.name.localeCompare(b.name); });
    const stats = { total: list.length, approvedN: approved.length, trialN: trials.length, byType: {}, byStage: {} };
    list.forEach((e) => {
      stats.byType[e.type] = (stats.byType[e.type] || 0) + 1;
      const s = stats.byStage[e.stage.label] || (stats.byStage[e.stage.label] = { n: 0, rank: e.stage.rank });
      s.n++;
    });
    d.drugStats = stats;
    d.approvedTotal = approved.length; d.investigationalTotal = trials.length;
    const mechById = {};
    const mrows = mech && mech.drugs;
    (mrows || []).forEach((m) => {
      mechById[m.id] = (m.mechanismsOfAction && m.mechanismsOfAction.rows) || [];
      d.mechRows = d.mechRows.concat(mechById[m.id]);
    });
    function how(e) {
      const m = mechById[e.id];
      if (!m || !m.length) return mrows ? 'Mechanism not listed' : 'Mechanism could not be loaded';
      const uniq = []; m.forEach((x) => { if (x.mechanismOfAction && uniq.indexOf(x.mechanismOfAction) < 0) uniq.push(x.mechanismOfAction); });
      return uniq.slice(0, 2).join('; ') || 'Mechanism not listed';
    }
    d.approvedNames = patientMedicines(approved.map((e) => e.name));
    d.shownIds = approved.slice(0, 12).concat(trials.slice(0, 12)).map((e) => { return e.id; });
    d.current = approved.slice(0, 12).map((e) => { return { name: e.name, how: how(e), statusText: 'Approved' }; });
    d.emerging = trials.slice(0, 12).map((e) => { return { name: e.name, how: how(e), stage: e.stage.label }; });
  }

  d.timeline = [];
  if (!papers) { d.errors.papers = true; } else { d.timeline = genTimelineEvents(d, papers); }

  d.overview = genOverview(d);
  d.symptomsSummary = genSymptoms(d);
  d.engineering = genTherapy(d);
  return d;
}
