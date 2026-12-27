"""Translate condition names, descriptions and symptom names with local translation models.

    python3 translate.py <work folder> <language> <names|symptoms|texts|words> <marian|nllb|hy> [seconds]

marian  Helsinki-NLP opus-mt models, converted with ct2-transformers-converter: Spanish and
        Arabic (opus-mt-tc-big, CC-BY-4.0), Hindi and Bengali (opus-mt-tc-bible-big, Apache-2.0)
nllb    NLLB-200 distilled 1.3B for ctranslate2 (CC-BY-NC-4.0, so not for commercial use): second
        try at Hindi and Bengali names, which the first model sometimes leaves half in English
hy      tencent/Hy-MT3-1.8B-GGUF (Apache-2.0) on a llama.cpp server: Chinese, and a second try
        at whatever the others got wrong, this time with the glossary in the request
            llama-server -m Hy-MT3-1.8B-Q4_K_M.gguf --port 8131 -t 4 -c 24576 -np 32

The part called words translates single terms the models left in English inside a good sentence;
they are then filled in wherever they were left.

Adds one JSON line per text to <work folder>/<language>.jsonl and can be stopped and restarted.
A translation that fails a check is never published. The checks catch missing numbers, lost
negatives, the wrong script, loops, and critical medical words that are not in glossary.tsv's
list of right answers; they do not replace a fluent medical reader.
"""
import collections, concurrent.futures, csv, json, os, re, sys, time, unicodedata, urllib.request

LANGUAGES = {'es': 'Spanish', 'zh': 'Simplified Chinese', 'hi': 'Hindi', 'ar': 'Arabic', 'bn': 'Bengali'}
SCRIPT = {'ar': r'[\u0600-\u06ff]', 'zh': r'[\u4e00-\u9fff]', 'hi': r'[\u0900-\u097f]', 'bn': r'[\u0980-\u09ff]'}
OTHER = {'es': r'[\u0400-\u04ff\u0600-\u0dff\u3040-\u9fff\uac00-\ud7af]', 'ar': r'[\u0400-\u04ff\u0900-\u0dff\u3040-\u9fff\uac00-\ud7af]',
         'zh': r'[\u0400-\u04ff\u0600-\u0dff\u3040-\u30ff\uac00-\ud7af]', 'hi': r'[\u0400-\u04ff\u0600-\u06ff\u0980-\u0dff\u3040-\u9fff\uac00-\ud7af]',
         'bn': r'[\u0400-\u04ff\u0600-\u06ff\u0900-\u0963\u0970-\u097f\u3040-\u9fff\uac00-\ud7af]'}
DIGITS = str.maketrans('٠١٢٣٤٥٦٧٨٩०१२३४५६७८९০১২৩৪৫৬৭৮৯', '0123456789' * 3)
ASK = ('Translate the following text into {}. Note that you should **only output the translated result '
       'without any additional explanation**:\n\n{}')

ASK_TERM = ASK.replace('the following text into {}', 'the following medical term into {}, written in its own script')

NO = re.compile(r"\b(no|not|without|never|cannot)\b", re.I)
NEGATIVE = {'es': r'\b(no|sin|ni|nunca|ning[uú]n\w*|tampoco|ausencia|carece\w*|falta)\b', 'zh': '[不无非没未缺免]|排除', 'ar': r'لا|لم|ليس|غير|دون|عدم|لن|انعدام|غياب|خال',
            'hi': r'नहीं|बिना|(?<!\w)न(?!\w)|ना|रहित|अभाव|गैर|अनुपस्थित|कोई|असमर्थ|अज्ञात|हीन', 'bn': r'না|নয়|নেই|ছাড়া|ছাড়া|বিহীন|অভাব|নি|অনুপস্থিত|অজানা|অক্ষম|হীন|কোন'}
INDIC = 'opus-mt-tc-bible-big-deu_eng_fra_por_spa-inc'
MARIAN = {'es': ('opus-mt-tc-big-en-es', []), 'ar': ('opus-mt-tc-big-en-ar', []), 'hi': (INDIC, ['>>hin<<']), 'bn': (INDIC, ['>>ben<<'])}
plain = lambda text: re.sub(r'[\u0300-\u036f\u064b-\u0652\u0640]', '', unicodedata.normalize('NFD', text))  # No accents.
composed = lambda text: unicodedata.normalize('NFC', text)  # One spelling for Bengali and Hindi dotted letters.
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'glossary.tsv'), encoding='utf8') as file:
    GLOSSARY = [(re.compile(rf"\b({row['en']})\b", re.I), {**{lang: composed(row[lang]) for lang in ('zh', 'hi', 'bn')}, 'en': row['en'], 'es': plain(row['es']), 'ar': plain(row['ar'])}) for row in csv.DictReader(file, delimiter='\t')]


# Words that are only ever here because the English one has a second meaning: abduction, arrest,
# vessel, contracture, girdle, salivary, aortic, pupil, orbital, gaze.
WRONG = {'es': r'secuestro de|¿', 'zh': r'绑架|逮捕|船只|合同', 'hi': r'अपहरण|गिरफ्तार|पोत|अनुबंध|छात्र|लंगोट|बुकमार्क|मैनीक्योर|अदरक',
         'ar': r'اختطاف|اعتقال|سفينة|العقود|المداري|مدارية|شهواني|المخدرات', 'bn': r'অপহরণ|গ্রেপ্তার|গ্রেফতার|জাহাজ|চুক্তি|ছাত্র|বুকমার্ক|গাড়ি|গাড়ি|লবণাক্ত|মহাজাগতিক|আর্কটিক'}
SMALL = set('of the and or with without in to due by a an for from not type is on at as than'.split())
SMALL |= set('de del la las el los y o e con sin por en a al debido का की के को में से और या पर এর ও এবং বা'.split())
words = lambda text: [w for w in re.split(r'[\s\-/,()،.–;:]+', text) if w and not w.isdigit() and w.lower() not in SMALL]


def tidy(text):
    """The English as the models like it: plain dashes, and no MeSH-style CAPITAL WORDS."""
    return re.sub(r'\b[A-Z]{7,}\b', lambda m: m[0].lower(), re.sub('[\u2010-\u2015]', '-', text)).replace('\ufffd', '"')


LEFTOVER = re.compile(r'(?<![A-Za-z0-9])(?<![A-Za-z0-9]-)[A-Za-z]?[a-z]{3,}(?![A-Za-z0-9])')


def leftovers(text, long):
    """English words in a translation. In long texts a capital letter means a person or a species."""
    return [w for w in LEFTOVER.findall(text) if len(w) > 4 and not (long and w[0].isupper())]


def load(folder, lang):
    """Every translation so far, with leftover English words filled in."""
    path = f'{folder}/{lang}.jsonl'
    rows = [json.loads(line) for line in open(path, encoding='utf8')] if os.path.exists(path) else []
    if lang in ('hi', 'bn', 'ar'):
        table = {}
        for row in rows:
            if row['e'].isalpha() and not problem(row['e'], row['t'], lang):
                table.setdefault(row['e'].lower(), row['t'].strip(' .।'))
        for row in rows:
            row['t'] = LEFTOVER.sub(lambda m: table.get(m[0].lower(), m[0]) if len(m[0]) > 4 else m[0], row['t'])
    return rows


SENTENCE = re.compile(r'.+?(?:[.!?](?=\s+[A-Z]|$)|$)')


def shorten(text, limit=420):
    """The first whole sentences of a description, without reference codes."""
    text = re.sub(r'\s*\[[^\]]*\]|\s*\([^()]*(?:PMID|MIM)[^()]*\)', '', text or '')
    text = re.sub(r'\s+', ' ', text).strip()
    out = ''
    for sentence in SENTENCE.findall(text):
        if out and len(out) + len(sentence) > limit:
            break
        out += sentence
    return out.strip()


def problem(english, text, lang):
    """Why a translation cannot be used, or None."""
    if not text:
        return 'empty'
    numbers = lambda s: collections.Counter(re.findall(r'\d+', s.translate(DIGITS)))
    # Small numbers may be written as words; no other number may appear or go missing.
    changed = (numbers(english) - numbers(text)) + (numbers(text) - numbers(english))
    if any(len(n) > 1 for n in changed) or (changed and len(english) < 80):
        return 'numbers'
    if re.search(r'(.{4,}?)\1{2,}', text):
        return 'repeats'
    if re.search(OTHER[lang], text):
        return 'other script'
    ratio, (low, high) = len(text) / len(english), (.1, 1.1) if lang == 'zh' else (.4, 2.4)
    if len(english) > 30 and not low < ratio < high:
        return 'length'
    if lang in SCRIPT:
        own = len(re.findall(SCRIPT[lang], text))
        latin = len(re.findall(r'[A-Za-z]', re.sub(r'\b[A-Z0-9][A-Za-z0-9-]*[A-Z0-9]\b', '', text)))
        if not own and re.search(r'[a-z]{4}', english):
            return 'untranslated'
        if lang != 'zh' and leftovers(text, len(english) >= 130):
            return 'partly English'
        if own < latin * (.5 if lang == 'zh' else 1):
            return 'mostly English'
    elif len(english) > 40 and text.strip(' .').lower() == english.strip(' .').lower():
        return 'untranslated'
    if len(english) < 200 and '\n' in text:
        return 'extra lines'
    if NO.search(english) and not re.search(NEGATIVE[lang], text, re.I):
        return 'lost negative'
    if '\u2047' in text or '<unk>' in text:
        return 'unknown character'
    if re.search(composed(WRONG[lang]), composed(text)) and not re.search(r'\?|misuse|abuse|addict|illicit|opioid|narcotic|students?\b', english):
        return 'wrong sense'
    # A name with fewer words than the English has usually lost one ("dilated", "acquired").
    if lang != 'zh' and len(english) < 80 and not english.endswith('.') and len(words(text)) < len(words(english)):
        return 'lost word'
    simple = plain(text) if lang in ('es', 'ar') else composed(text)
    for english_word, row in GLOSSARY:
        if english_word.search(english) and not re.search(row[lang], simple, re.I):
            return 'glossary: ' + row['en'].split('|')[0]
    return None


def ask(english, lang, temperature=0.0, hints=True):
    words = [(m[0], row[lang].split('|')[0]) for pattern, row in GLOSSARY if (m := pattern.search(english))] if hints else []
    prompt = (ASK_TERM if english.isalpha() else ASK).format(LANGUAGES[lang], english)
    if words:
        prompt = 'Reference the following translations:\n' + '\n'.join(f'{a} translates to {b}' for a, b in words) + '\n\n' + prompt
    body = {'messages': [{'role': 'user', 'content': prompt}], 'temperature': temperature, 'max_tokens': 60 + len(english), 'cache_prompt': True, 'seed': 7}
    request = urllib.request.Request('http://localhost:8131/v1/chat/completions', json.dumps(body).encode(), {'Content-Type': 'application/json'})
    answer = json.load(urllib.request.urlopen(request, timeout=900))['choices'][0]
    return '' if answer['finish_reason'] == 'length' else re.sub(r'[ \t]+', ' ', answer['message']['content']).strip()


def hy(lang):
    pool = concurrent.futures.ThreadPoolExecutor(32)

    def one(english):
        for temperature, hints in ((0.0, False), (0.0, True), (0.5, True)):
            text = ask(english, lang, temperature, hints)
            if not problem(english, text, lang):
                break
        return text
    return lambda batch: list(pool.map(one, batch))


def by_sentence(translate):
    """These models were trained on single sentences."""
    def run(batch):
        split = [[x.strip() for x in SENTENCE.findall(text)] for text in batch]
        unique = sorted({x for sentences in split for x in sentences if x}, key=len)
        done = dict(zip(unique, translate(unique)))
        return [' '.join(done[x] for x in sentences if x) for sentences in split]
    return run


def marian(lang):
    import ctranslate2, sentencepiece
    name, start = MARIAN[lang]
    source, target = (sentencepiece.SentencePieceProcessor(model_file=f'models/{name}/{x}.spm') for x in ('source', 'target'))
    model = ctranslate2.Translator(f'ct2/{name}', device='cpu', inter_threads=4, intra_threads=1, compute_type='int8')

    def translate(batch):
        out = model.translate_batch([start + source.encode(x, out_type=str) + ['</s>'] for x in batch], beam_size=3,
                                    max_batch_size=1024, batch_type='tokens', max_decoding_length=400)
        return [re.sub(r'\s+', ' ', target.decode(o.hypotheses[0])).strip() for o in out]
    return by_sentence(translate)


def nllb(lang):
    import ctranslate2
    from tokenizers import Tokenizer
    tokens, target = Tokenizer.from_file('ct2/nllb/tokenizer.json'), {'hi': 'hin_Deva', 'bn': 'ben_Beng'}[lang]
    model = ctranslate2.Translator('ct2/nllb', device='cpu', inter_threads=4, intra_threads=1, compute_type='int8')

    def translate(batch):
        out = model.translate_batch([['eng_Latn'] + tokens.encode(t, add_special_tokens=False).tokens + ['</s>'] for t in batch],
                                    beam_size=2, target_prefix=[[target]] * len(batch), max_batch_size=1024, batch_type='tokens', max_decoding_length=300)
        return [tokens.decode([i for w in o.hypotheses[0][1:] if (i := tokens.token_to_id(w)) is not None]).strip() for o in out]
    return by_sentence(translate)


def main(folder, lang, part, engine, seconds=6900):
    path, good, tried, rows = f'{folder}/{lang}.jsonl', set(), set(), load(folder, lang)
    for row in rows:
        tried.add((row['e'], row['by']))
        if not problem(row['e'], row['t'], lang):
            good.add(row['e'])
    if part == 'words':
        wanted = [w.lower() for row in rows if row['e'] not in good for w in leftovers(row['t'], len(row['e']) >= 130)]
        wanted = [w for w, _ in collections.Counter(wanted).most_common()]
    else:
        wanted = json.load(open(f'{folder}/todo-{lang}.json'))[part]
    todo = [t for t in dict.fromkeys(wanted) if t not in good and (t, engine) not in tried]
    print(lang, part, engine, 'to do', len(todo), 'characters', sum(map(len, todo)), flush=True)
    if not todo:
        return
    run, start, bad, chars, size = globals()[engine](lang), time.time(), 0, 0, 256
    with open(path, 'a', encoding='utf8') as out:
        for i in range(0, len(todo), size):
            batch = todo[i:i + size]
            for english, text in zip(batch, run([tidy(t) for t in batch])):
                why = problem(english, text, lang)
                out.write(json.dumps({'e': english, 't': text, 'by': engine, 'bad': why}, ensure_ascii=False) + '\n')
                bad += bool(why); chars += len(english)
            out.flush()
            print(lang, part, engine, i + len(batch), 'left out', bad, f'{chars / (time.time() - start):.0f} characters/s', flush=True)
            if time.time() - start > float(seconds):
                break


if __name__ == '__main__':
    main(*sys.argv[1:])
