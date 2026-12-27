import { CLINICAL_TRIALS_URL } from '../config.js';
import { fetchJson, withParams } from '../lib/http.js';

const FIELDS = 'NCTId,BriefTitle,OverallStatus,Phase,MinimumAge,MaximumAge,Sex,LeadSponsorName';

export const registryUrl = (term) => `https://clinicaltrials.gov/search?cond=${encodeURIComponent(term)}`;

export async function searchTrials({ term, status, pageToken }) {
  const params = { 'query.cond': term, pageSize: '12', countTotal: 'true', fields: FIELDS };
  if (status) params['filter.overallStatus'] = status;
  if (pageToken) params.pageToken = pageToken;
  const data = await fetchJson(withParams(CLINICAL_TRIALS_URL, params));
  return {
    total: data.totalCount,
    nextPageToken: data.nextPageToken || null,
    studies: (data.studies || []).map(toStudy)
  };
}

function toStudy({ protocolSection: p = {} }) {
  const eligibility = p.eligibilityModule || {};
  return {
    id: p.identificationModule?.nctId || '',
    title: p.identificationModule?.briefTitle || '',
    status: p.statusModule?.overallStatus || 'UNKNOWN',
    phases: p.designModule?.phases || [],
    sponsor: p.sponsorCollaboratorsModule?.leadSponsor?.name || '',
    minAge: eligibility.minimumAge || '',
    maxAge: eligibility.maximumAge || '',
    sex: eligibility.sex || ''
  };
}
