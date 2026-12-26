import { OPEN_TARGETS_URL } from '../config.js';
import { fetchJson, soft } from '../lib/http.js';
import { norm } from '../lib/text.js';
import { assemble } from '../model/disease.js';
import { FABRY } from '../data/fabry.js';
import { findPapers } from './europePmc.js';

const Q_SEARCH = 'query S($q: String!) { search(queryString: $q, entityNames: ["disease"], page: { index: 0, size: 8 }) { hits { id name description } } }';
const Q_CORE = 'query C($id: String!) { disease(efoId: $id) { id name description synonyms { relation terms } therapeuticAreas { name } } }';
const Q_PHEN = 'query P($id: String!) { disease(efoId: $id) { phenotypes(page: { index: 0, size: 200 }) { count rows { phenotypeHPO { name } evidence { aspect qualifierNot frequencyHPO { name } } } } } }';
const Q_GENES = 'query G($id: String!) { disease(efoId: $id) { associatedTargets(page: { index: 0, size: 6 }) { count rows { score datatypeScores { id score } target { id approvedSymbol approvedName } } } } }';
const Q_DRUGS = 'query D($id: String!) { disease(efoId: $id) { drugAndClinicalCandidates { count rows { maxClinicalStage drug { id name drugType } } } } }';
const Q_MECH = 'query M($ids: [String!]!) { drugs(chemblIds: $ids) { id mechanismsOfAction { rows { mechanismOfAction actionType targetName } } } }';
async function query(text, variables = {}) {
  const json = await fetchJson(OPEN_TARGETS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: text, variables })
  });
  if (!json.data) throw new Error(json.errors?.[0]?.message || 'graphql');
  return json.data;
}

export async function searchDiseases(q) {
  const data = await query(Q_SEARCH, { q });
  return data.search?.hits || [];
}

export async function fetchDisease(id) {
  const core = await query(Q_CORE, { id });
  if (!core.disease) throw new Error('not found');
  const { name } = core.disease;
  if (norm(name) === 'fabry disease') return { ...FABRY, id };

  const [phenotypes, genes, drugs, papers] = await Promise.all([
    soft(query(Q_PHEN, { id })),
    soft(query(Q_GENES, { id })),
    soft(query(Q_DRUGS, { id })),
    soft(findPapers(name))
  ]);
  const draft = assemble(core, phenotypes, genes, drugs, null, papers);
  const ids = draft.shownIds || [];
  const mechanisms = ids.length ? await soft(query(Q_MECH, { ids })) : null;
  return assemble(core, phenotypes, genes, drugs, mechanisms, papers);
}
