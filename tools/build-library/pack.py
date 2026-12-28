"""Write data/i18n/<language>/ from people's translations and the checked machine ones.

    python3 pack.py <work folder>

The file split must match js/services/library.js. Prints what is still missing.
"""
import csv, json, os, re, sys
from translate import LANGUAGES, WORDS_AR, load, missing, shorten, usable

BEST = ('hand', 'anatomy', 'cause', 'short', 'retell')  # The rest in the order they ran.
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'data', 'i18n')
DISEASE_FILES, SYMPTOM_FILES = 128, 16
shard = lambda id, count: int(re.search(r'\d+$', id)[0]) % count


def table(name, lang):
    rows = csv.DictReader(open(os.path.join(HERE, name), encoding='utf8'), delimiter='\t')
    return {row['en']: row[lang] for row in rows if row.get(lang)}


def tidy(text):
    """Drop Orphanet's own notes ("OBSOLETO: ") and put right a Hindi visarga typed as a colon."""
    text = re.sub(r'^(OBSOLET[OE]|NO ES ENFERMEDAD[^:]*): *', '', text or '')
    return re.sub(r'(अध|अन्त): ?', r'\1ः', text).replace('नि: शुल्क', 'मुक्त')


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
    write('', 'index', {'conditions': sorted(d['id'] for d in conditions), 'described': sorted(d['id'] for d in conditions if shorten(d['description'])),
                        'symptoms': sorted(symptoms), 'areas': sorted(areas)})
    for lang in LANGUAGES:
        os.makedirs(os.path.join(OUT, lang), exist_ok=True)
        machine = {}
        # The Arabic with the most of its terms right; of equals, the one made with the term list. The second try in Hindi and Bengali.
        for row in sorted(load(work, lang), key=lambda row: (BEST.index(row['by']) if row['by'] in BEST else len(BEST), missing(row, lang), row['by'] not in ('terms', 'again', 'order'))):
            if usable(row, lang):
                machine.setdefault(row['e'], row['t'])
        fixed = {**(WORDS_AR if lang == 'ar' else {}), **{english.lower(): name for english, name in table('corrections.tsv', lang).items()}}

        # A name put right by hand is also put right where a longer name or a description repeats the wrong one.
        wrong = {name.lower(): text for name, text in machine.items()} if lang in ('zh', 'hi', 'bn') else {}
        swaps = {english: (wrong[english], name) for english, name in fixed.items()
                 if len(wrong.get(english, '')) >= (3 if lang == 'zh' else 6) and wrong[english] not in name}
        names_put_right = re.compile(r'\b(' + '|'.join(map(re.escape, sorted(swaps, key=len, reverse=True))) + r')\b', re.I) if swaps else re.compile('(?!)')

        def consistent(english, text):
            for name in {found.lower() for found in names_put_right.findall(english)} if text else ():
                old, new = swaps[name]
                text = text.replace(old, new) if lang == 'zh' else re.sub(rf'(?<!\S){re.escape(old)}(?=[\s,.;:।)]|$)', lambda _: new, text)
            return text

        def by_hand(english):
            """From corrections.tsv, also for numbered forms: "cone-rod dystrophy 3"."""
            numbered = re.fullmatch(r'(.+) (\d+[A-Z]*)', english)
            return fixed.get(english.lower()) or (numbered and numbered[1].lower() in fixed and f'{fixed[numbered[1].lower()]} {numbered[2]}')

        names, files, left = {}, [{} for _ in range(DISEASE_FILES)], {'names': [], 'symptoms': [], 'texts': []}
        for d in conditions:
            id, own = d['id'], people[lang]
            name = by_hand(d['name']) or own['names'].get(id) or consistent(d['name'], machine.get(d['name']))
            english = shorten(d['description'])
            text = own['texts'].get(id) or consistent(english, machine.get(english))
            name, text = tidy(name), tidy(text)
            if name:
                names[id] = name
            else:
                left['names'].append(d['name'])
            if english and not text:
                left['texts'].append(english)
            files[shard(id, DISEASE_FILES)][id] = [name, text]
        terms = [{} for _ in range(SYMPTOM_FILES)]
        for id, english in symptoms.items():
            name = by_hand(english) or people[lang]['symptoms'].get(id) or consistent(english, machine.get(english))
            name = tidy(name)
            if name:
                terms[shard(id, SYMPTOM_FILES)][id] = name
            else:
                left['symptoms'].append(english)
        for i, data in enumerate(files):
            write(lang, f'conditions-{i}', data)
        for i, data in enumerate(terms):
            write(lang, f'symptoms-{i}', data)
        write(lang, 'names', names)
        write(lang, 'phrases', {**table('areas.tsv', lang), **table('fabry.tsv', lang)})
        json.dump(left, open(f'{work}/missing-{lang}.json', 'w', encoding='utf8'), ensure_ascii=False)
        print(lang, 'missing', {part: len(rows) for part, rows in left.items()})


if __name__ == '__main__':
    main(sys.argv[1])
