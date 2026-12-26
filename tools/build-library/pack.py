"""Write data/i18n/<language>/ from people's translations and the checked machine ones.

    python3 pack.py <work folder>

The file split must match js/services/library.js. Prints what is still missing.
"""
import csv, json, os, re, sys
from translate import LANGUAGES, problem, shorten

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'data', 'i18n')
DISEASE_FILES, SYMPTOM_FILES = 128, 16
shard = lambda id, count: int(re.search(r'\d+$', id)[0]) % count


def table(name, lang):
    rows = csv.DictReader(open(os.path.join(HERE, name), encoding='utf8'), delimiter='\t')
    return {row['en']: row[lang] for row in rows if row.get(lang)}


def write(lang, name, data):
    with open(os.path.join(OUT, lang, f'{name}.json'), 'w', encoding='utf8') as file:
        json.dump(data, file, ensure_ascii=False, separators=(',', ':'), sort_keys=True)


def main(work):
    conditions = json.load(open(f'{work}/sources/conditions.json'))
    symptoms = json.load(open(f'{work}/sources/symptoms.json'))
    people = json.load(open(f'{work}/people.json', encoding='utf8'))
    areas = {a['name'] for d in conditions for a in d['therapeuticAreas']} - {'phenotype'}
    os.makedirs(OUT, exist_ok=True)
    # What the tests expect to find in every language.
    write('', 'index', {'conditions': sorted(d['id'] for d in conditions), 'described': sorted(d['id'] for d in conditions if d['description']),
                        'symptoms': sorted(symptoms), 'areas': sorted(areas)})
    for lang in LANGUAGES:
        os.makedirs(os.path.join(OUT, lang), exist_ok=True)
        machine = {}
        path = f'{work}/{lang}.jsonl'
        for row in map(json.loads, open(path, encoding='utf8') if os.path.exists(path) else []):
            if not problem(row['e'], row['t'], lang):
                machine.setdefault(row['e'], row['t'])
        fixed = {english.lower(): name for english, name in table('corrections.tsv', lang).items()}
        names, files, missing = {}, [{} for _ in range(DISEASE_FILES)], {'names': [], 'symptoms': [], 'texts': []}
        for d in conditions:
            id, own = d['id'], people[lang]
            name = fixed.get(d['name'].lower()) or own['names'].get(id) or machine.get(d['name'])
            english = shorten(d['description'])
            text = own['texts'].get(id) or machine.get(english)
            if name:
                names[id] = name
            else:
                missing['names'].append(d['name'])
            if english and not text:
                missing['texts'].append(english)
            files[shard(id, DISEASE_FILES)][id] = [name or '', text or '']
        terms = [{} for _ in range(SYMPTOM_FILES)]
        for id, english in symptoms.items():
            name = people[lang]['symptoms'].get(id) or machine.get(english)
            if name:
                terms[shard(id, SYMPTOM_FILES)][id] = name
            else:
                missing['symptoms'].append(english)
        for i, data in enumerate(files):
            write(lang, f'conditions-{i}', data)
        for i, data in enumerate(terms):
            write(lang, f'symptoms-{i}', data)
        write(lang, 'names', names)
        write(lang, 'phrases', {**table('areas.tsv', lang), **table('fabry.tsv', lang)})
        json.dump(missing, open(f'{work}/missing-{lang}.json', 'w', encoding='utf8'), ensure_ascii=False)
        print(lang, 'missing', {part: len(rows) for part, rows in missing.items()})


if __name__ == '__main__':
    main(sys.argv[1])
