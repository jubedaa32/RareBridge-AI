import { EUROPE_PMC_URL } from '../config.js';
import { fetchJson, soft, withParams } from '../lib/http.js';

async function search(name, sort, pageSize) {
  const json = await fetchJson(withParams(EUROPE_PMC_URL, {
    query: `TITLE:"${name.replace(/"/g, ' ')}" AND SRC:MED`,
    format: 'json', resultType: 'lite', pageSize, sort
  }));
  return json.resultList?.result || [];
}

export async function findPapers(name) {
  const [cited, oldest] = await Promise.all([
    search(name, 'CITED desc', 25),
    soft(search(name, 'P_PDATE_D asc', 1))
  ]);
  return { cited, earliest: oldest?.[0] || null };
}
