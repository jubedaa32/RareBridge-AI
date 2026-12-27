/* Every outside address and tunable lives here. */

/* Set this to a form endpoint (for example a Formspree URL) to receive corrections.
   While it is empty, the dialog says plainly that nothing was sent. */
export const CORRECTION_ENDPOINT = '';

export const OPEN_TARGETS_URL = 'https://api.platform.opentargets.org/api/v4/graphql';
export const EUROPE_PMC_URL = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search';
export const CLINICAL_TRIALS_URL = 'https://clinicaltrials.gov/api/v2/studies';
export const WIKIDATA_URL = 'https://www.wikidata.org/w/api.php';
export const TRANSLATE_URL = 'https://api.mymemory.translated.net/get';
export const wikipediaUrl = (code) => `https://${code}.wikipedia.org/w/api.php`;

export const REQUEST_TIMEOUT_MS = 15000;
