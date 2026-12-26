"""Download the public sources of the translation library into <work folder>/sources.

    python3 fetch.py <work folder>

Condition ids come from the EFO release; names, descriptions and symptoms from Open Targets.
Wikidata's query service allows few requests per minute, so run this once and keep the folder.
"""
import concurrent.futures, json, os, re, sys, time, urllib.parse, urllib.request

EFO = 'https://github.com/EBISPOT/efo/releases/latest/download/efo.obo'
HPO = 'https://raw.githubusercontent.com/obophenotype/hpo-translations/main/babelon/hp-{}.babelon.tsv'
ORPHANET = 'https://www.orphadata.com/data/xml/es_product1.xml'
OPEN_TARGETS = 'https://api.platform.opentargets.org/api/v4/graphql'
WIKIDATA = 'https://query.wikidata.org/sparql?'
QUERY = '''query($ids: [String!]!) { diseases(efoIds: $ids) { id name description therapeuticAreas { id name }
  associatedTargets { count } phenotypes(page: {index: 0, size: 200}) { count rows { phenotypeHPO { id name } } } } }'''
LABELS = '''SELECT ?m ?l ?x WHERE { ?i wdt:P5270 ?m; rdfs:label ?x. BIND(LANG(?x) AS ?l)
  FILTER(?l IN ("es","zh-hans","zh-cn","zh","hi","ar","bn")) }'''
# Measurements, biological processes and similar entries share the database but are not conditions.
OTHER_IDS = ('OBA', 'GO', 'OBI', 'PATO', 'OGMS', 'MP')
OTHER_AREAS = {'EFO_0001444', 'GO_0008150'}


def fetch(url, data=None, headers=None, tries=5):
    for attempt in range(tries):
        try:
            request = urllib.request.Request(url, data, {'User-Agent': 'translation-library-builder/1.0', **(headers or {})})
            return urllib.request.urlopen(request, timeout=300).read()
        except OSError:
            if attempt == tries - 1:
                raise
            time.sleep(5 * (attempt + 1) if 'wikidata' not in url else 75)


def diseases(ids):
    body = json.dumps({'query': QUERY, 'variables': {'ids': ids}}).encode()
    return json.loads(fetch(OPEN_TARGETS, body, {'Content-Type': 'application/json'}))['data']['diseases']


def main(work):
    folder = os.path.join(work, 'sources')
    os.makedirs(folder, exist_ok=True)
    path = lambda name: os.path.join(folder, name)
    for name, url in {'efo.obo': EFO, 'orphanet-es.xml': ORPHANET, **{f'hp-{c}.tsv': HPO.format(c) for c in ('es', 'zh', 'ar')}}.items():
        if not os.path.exists(path(name)):
            open(path(name), 'wb').write(fetch(url))
            print(name)
    if not os.path.exists(path('wikidata.json')):
        labels = {}
        for row in json.loads(fetch(WIKIDATA + urllib.parse.urlencode({'query': LABELS}), headers={'Accept': 'application/json'}))['results']['bindings']:
            labels.setdefault(row['l']['value'], {}).setdefault(row['m']['value'], []).append(row['x']['value'])
        json.dump(labels, open(path('wikidata.json'), 'w'), ensure_ascii=False)
    ids = {re.split('[/]', line[4:].strip())[-1].replace('efo:', '').replace(':', '_') for line in open(path('efo.obo'), encoding='utf8') if line.startswith('id: ')}
    ids = sorted(i for i in ids if re.fullmatch(r'[A-Za-z]+_\d+', i) and not i.startswith(OTHER_IDS))
    found = {}
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for rows in pool.map(diseases, [ids[i:i + 100] for i in range(0, len(ids), 100)]):
            found.update((d['id'], d) for d in rows)
    conditions = [d for d in found.values() if d['id'] not in OTHER_AREAS and not OTHER_AREAS & {a['id'] for a in d['therapeuticAreas']}]
    symptoms = {r['phenotypeHPO']['id'].replace(':', '_'): r['phenotypeHPO']['name'] for d in conditions for r in d['phenotypes']['rows'] if r['phenotypeHPO']}
    symptoms.update((d['id'], d['name']) for d in conditions if d['id'].startswith('HP_'))
    json.dump(conditions, open(path('conditions.json'), 'w'))
    json.dump(symptoms, open(path('symptoms.json'), 'w'))
    print(len(conditions), 'conditions', len(symptoms), 'symptoms')


if __name__ == '__main__':
    main(sys.argv[1])
