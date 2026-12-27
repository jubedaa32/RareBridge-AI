"""Use translations made by people wherever they exist, and list what is left for translate.py.

    python3 plan.py <work folder>

People: Orphanet (Spanish names and definitions, CC-BY-4.0), the official HPO translations
(Spanish, Chinese, Arabic), Wikidata labels (CC0), and the tables in this folder.
Writes people.json and todo-<language>.json.
"""
import collections, csv, html, json, os, re, sys, xml.etree.ElementTree as ET
from opencc import OpenCC  # pip install opencc-python-reimplemented
from translate import LANGUAGES, OTHER, SCRIPT, shorten

HERE = os.path.dirname(os.path.abspath(__file__))
simplified = OpenCC('tw2sp').convert
table = lambda name: list(csv.DictReader(open(os.path.join(HERE, name), encoding='utf8'), delimiter='\t'))


def orphanet(folder, conditions):
    """{condition id: [Spanish name, Spanish definition]}, joined by curated equivalence only."""
    code, current = {}, None
    for line in open(f'{folder}/efo.obo', encoding='utf8'):
        if line.startswith('id: '):
            current = line[4:].strip().split('/')[-1].replace('efo:', '').replace(':', '_')
        elif match := re.match(r'xref: Orphanet:(\d+) .*equivalentTo', line):
            code[current] = match[1]
    entries = {}
    for d in ET.parse(f'{folder}/orphanet-es.xml').getroot().iter('Disorder'):
        text = re.sub(r'<[^>]+>|\s+', ' ', html.unescape(d.findtext('.//Contents') or '')).strip()
        if d.findtext('OrphaCode'):
            entries[d.findtext('OrphaCode')] = [d.findtext('Name'), text]
    out = {}
    for d in conditions:
        number = d['id'][9:] if d['id'].startswith('Orphanet_') else code.get(d['id'])
        if number in entries:
            out[d['id']] = entries[number]
    return out


def main(work):
    folder = f'{work}/sources'
    load = lambda name: json.load(open(f'{folder}/{name}', encoding='utf8'))
    conditions, symptoms, wikidata = load('conditions.json'), load('symptoms.json'), load('wikidata.json')
    conditions.sort(key=lambda d: -d['associatedTargets']['count'])  # The most studied first.
    spanish, by_hand, people = orphanet(folder, conditions), table('symptoms-hi-bn.tsv'), {}
    for lang in LANGUAGES:
        official = {}
        if os.path.exists(f'{folder}/hp-{lang}.tsv'):
            for row in csv.DictReader(open(f'{folder}/hp-{lang}.tsv', encoding='utf8'), delimiter='\t', quoting=csv.QUOTE_NONE):
                if row['translation_value'] and row['predicate_id'] == 'rdfs:label':
                    official[row['subject_id'].replace(':', '_')] = row['translation_value'].strip()
        hand = {row['en'].lower(): row[lang] for row in by_hand} if lang in by_hand[0] else {}

        def label(d):
            for code in ('zh-cn', 'zh-hans', 'zh') if lang == 'zh' else (lang,):
                found = set(wikidata[code].get(d['id'], []))
                text = found.pop() if len(found) == 1 else ''
                if code == 'zh':
                    text = simplified(text)  # Some of these labels are in Traditional Chinese.
                if text and re.search(SCRIPT.get(lang, '.'), text) and not re.search(OTHER[lang], text) and text.lower() != d['name'].lower():
                    return text
            return None

        names, texts, sources = {}, {}, collections.Counter()
        for d in conditions:
            own = spanish.get(d['id'], ['', '']) if lang == 'es' else ['', '']
            for source, name in (('orphanet', own[0]), ('hpo', official.get(d['id'])), ('hand', hand.get(d['name'].lower())), ('wikidata', label(d))):
                if name:
                    names[d['id']] = name
                    sources[source] += 1
                    break
            if own[1]:
                texts[d['id']] = shorten(own[1])
        known = {i: official.get(i) or hand.get(name.lower()) for i, name in symptoms.items()}
        people[lang] = {'names': names, 'texts': texts, 'symptoms': {i: name for i, name in known.items() if name}}
        todo = {'names': [d['name'] for d in conditions if d['id'] not in names],
                'symptoms': [name for i, name in symptoms.items() if not known[i]],
                'texts': [shorten(d['description']) for d in conditions if d['description'] and d['id'] not in texts]}
        todo = {part: list(dict.fromkeys(filter(None, rows))) for part, rows in todo.items()}
        json.dump(todo, open(f'{work}/todo-{lang}.json', 'w', encoding='utf8'), ensure_ascii=False)
        print(lang, dict(sources), 'left:', {part: len(rows) for part, rows in todo.items()})
    json.dump(people, open(f'{work}/people.json', 'w', encoding='utf8'), ensure_ascii=False)


if __name__ == '__main__':
    main(sys.argv[1])
