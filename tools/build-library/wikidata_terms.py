"""Arabic medical terms written by people: Wikidata items that have a MeSH id (CC0).

    python3 wikidata_terms.py <work folder>

The models are unreliable on single Arabic terms, so these fill in names and words that
translate.py could not. Run it after "translate.py <work> ar names marian". One request a minute.
"""
import collections, json, os, re, sys, time, urllib.parse, urllib.request
from translate import leftovers, load, problem

QUERY = ('SELECT ?en ?l WHERE {{ ?i wdt:P486 ?x ; rdfs:label ?l . FILTER(LANG(?l)="ar") '
         '?i {} ?en . FILTER(LANG(?en)="en") }}')


def fetch(path):
    if not os.path.exists(path):
        out = []
        for name in ('rdfs:label', 'skos:altLabel'):  # The main name counts before other names.
            body = urllib.parse.urlencode({'query': QUERY.format(name)}).encode()
            request = urllib.request.Request('https://query.wikidata.org/sparql', body, {
                'Accept': 'application/sparql-results+json', 'User-Agent': 'medical-term-lookup/1.0 (batch script)'})
            rows = json.load(urllib.request.urlopen(request, timeout=100))['results']['bindings']
            out.append([[row['en']['value'], row['l']['value']] for row in rows])
            time.sleep(62)
        json.dump(out, open(path, 'w', encoding='utf8'), ensure_ascii=False)
    return json.load(open(path, encoding='utf8'))


def main(work):
    known = {}
    for rows in fetch(f'{work}/sources/wikidata-ar-terms.json'):
        found = collections.defaultdict(set)
        for english, arabic in rows:
            found[english.lower()].add(re.sub(r'\s*\([^)]*\)$', '', arabic))
        for english, names in found.items():
            if len(names) == 1:  # Skip words with more than one meaning.
                known.setdefault(english, names.pop())
    rows = load(work, 'ar')
    good = {row['e'] for row in rows if not problem(row['e'], row['t'], 'ar')}
    todo = json.load(open(f'{work}/todo-ar.json', encoding='utf8'))
    raw = [json.loads(line) for line in open(f'{work}/ar.jsonl', encoding='utf8')]
    left = {w.lower() for row in raw for w in leftovers(row['t'], len(row['e']) >= 130)}
    wanted = [t for t in dict.fromkeys(todo['names'] + todo['symptoms'] + sorted(left)) if t not in good or t in left]
    new = [{'e': t, 't': known[t.lower()], 'by': 'wikidata', 'bad': None} for t in wanted
           if t.lower() in known and not problem(t, known[t.lower()], 'ar')]
    raw = [row for row in raw if row['by'] != 'wikidata']
    with open(f'{work}/ar.jsonl', 'w', encoding='utf8') as file:  # First, so that they win.
        file.writelines(json.dumps(row, ensure_ascii=False) + '\n' for row in new + raw)
    print('used', len(new))


if __name__ == '__main__':
    main(sys.argv[1])
