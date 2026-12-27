import assert from 'node:assert/strict';
import test from 'node:test';
import { assemble, patientMedicines, stageInfo } from '../js/model/disease.js';
import { chooseInitial } from '../js/state.js';

const core = { disease: { id: 'X_1', name: 'test disease', description: 'A test.', synonyms: [], therapeuticAreas: [] } };

test('a failed source is flagged, not shown as empty', () => {
  const d = assemble(core, null, null, null, null, null);
  assert.deepEqual(d.errors, { symptoms: true, genes: true, drugs: true, papers: true });
});

test('withdrawn drugs are left out, and approved and trial drugs are separated', () => {
  const row = (id, stage) => ({ maxClinicalStage: stage, drug: { id, name: id, drugType: 'Small molecule' } });
  const drugs = { disease: { drugAndClinicalCandidates: { rows: [row('A', 'APPROVAL'), row('B', 'PHASE_2'), row('C', 'WITHDRAWN')] } } };
  const d = assemble(core, null, null, drugs, null, null);
  assert.deepEqual([d.current.map((x) => x.name), d.emerging.map((x) => x.name)], [['A'], ['B']]);
});

test('stageInfo reads combined phases', () => assert.equal(stageInfo('PHASE_1_2').label, 'Phase 1/2'));

test('a shared link beats saved choices, which beat the browser', () => {
  const pick = (query, saved, browserLanguages) => chooseInitial({ query: new URLSearchParams(query), saved, browserLanguages });
  assert.equal(pick('lang=bn', { lang: 'es' }, ['ar']).lang, 'bn');
  assert.equal(pick('', { lang: 'es' }, ['ar']).lang, 'es');
  assert.equal(pick('', {}, ['xx', 'ar-EG']).lang, 'ar');
  assert.equal(pick('lang=__proto__&for=nobody', {}, ['xx']).lang, 'en');
});

test('patients do not see scan tracers or duplicate salts', () => {
  const names = ['Donepezil', 'Donepezil hydrochloride', 'Florbetapir f 18', 'Florbetaben f18', 'Memantine hydrochloride', 'Interferon gamma-1b'];
  assert.deepEqual(patientMedicines(names), ['Donepezil', 'Memantine hydrochloride', 'Interferon gamma-1b']);
});
