/* Wikipedia and Wikidata give us text people wrote in the reader's own language, and let
   someone search with the name of the condition in that language. */
import { WIKIDATA_URL, wikipediaUrl } from '../config.js';
import { fetchJson, withParams } from '../lib/http.js';
import { sameCondition, trimToSentences } from '../lib/text.js';

const api = (url, params) => fetchJson(withParams(url, { action: 'query', format: 'json', formatversion: '2', origin: '*', ...params }));

/* Introduction of the article about a condition, or null when there is no safe match. */
export async function fetchIntro(englishName, wikiCode) {
  const english = await api(wikipediaUrl('en'), {
    titles: englishName, redirects: '1', prop: 'langlinks|pageprops', lllang: wikiCode, ppprop: 'disambiguation'
  });
  const page = english.query?.pages?.[0];
  const isSection = (english.query?.redirects || []).some((r) => r.tofragment);
  if (!page || page.missing || page.pageprops || isSection) return null;
  const title = wikiCode === 'en' ? page.title : page.langlinks?.[0]?.title;
  if (!title) return null;

  const params = { titles: title, redirects: '1', prop: 'extracts', exintro: '1', explaintext: '1' };
  if (wikiCode === 'zh') params.variant = 'zh-cn';
  const local = await api(wikipediaUrl(wikiCode), params);
  const text = trimToSentences(local.query?.pages?.[0]?.extract);
  if (text.length < 60) return null;
  return {
    title, text,
    exact: sameCondition(englishName, page.title),
    url: `https://${wikiCode}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
  };
}

/* Looks a word up in the reader's language and returns [{ name, english }]. */
export async function findNames(text, lang) {
  const found = await api(WIKIDATA_URL, { action: 'wbsearchentities', search: text, language: lang, uselang: lang, type: 'item', limit: '7' });
  const ids = (found.search || []).map((s) => s.id);
  if (!ids.length) return [];
  const labels = await api(WIKIDATA_URL, { action: 'wbgetentities', ids: ids.join('|'), props: 'labels', languages: `${lang}|en` });
  return ids.map((id) => labels.entities?.[id]?.labels || {})
    .filter((l) => l.en)
    .map((l) => ({ name: l[lang]?.value || text, english: l.en.value }));
}
