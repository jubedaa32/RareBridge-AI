"""Translate condition names, descriptions and symptom names with local translation models.

    python3 translate.py <work folder> <language> <names|symptoms|texts|words> <engine> [seconds]

marian  Helsinki-NLP opus-mt models, converted with ct2-transformers-converter: Spanish and
        Arabic (opus-mt-tc-big, CC-BY-4.0), Hindi and Bengali (opus-mt-tc-bible-big, Apache-2.0)
nbest   The same models: the first of their ten best answers that passes the checks
parts   Long names, one finding at a time, for what is left at the end
again     short Hindi and Bengali names, and odd ones, again by Hy with the glossary
terms     Arabic names again, by Hy, told the Arabic of every term in words-ar.tsv
order     Arabic names with the noun in the wrong place or a term missing, from a reordered English name
template  The descriptions that are one fixed sentence about a condition and a gene
cause     The same, in place of another engine's try at it
anatomy   Hindi and Bengali descriptions that only join a kind (kinds.tsv) to a body part (parts.tsv)
short     Hindi and Bengali descriptions of up to 100 characters again by Hy
rescue    shorter, with hy's translations
indic     Bengali descriptions by IndicTrans2 (MIT, the ctranslate2 copy in dl/it2), also checked with intruders-bn.tsv and terms-bn.tsv
shorter Descriptions without the sentences that fail, for what is left at the end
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
# The Chinese model invents literal readings of Greek and Latin terms ("stomatocytosis" as mouth cells),
# so it is told the right ones first, and checked against them.
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'words-zh.tsv'), encoding='utf8') as file:
    GLOSSARY += [(re.compile(rf"\b({row['en']})\b", re.I), {'en': row['en'], 'zh': row['zh'], 'es': '', 'hi': '', 'ar': '', 'bn': ''}) for row in csv.DictReader(file, delimiter='\t')]

# Everyday words these two languages got wrong in short names, where nothing around them tells which
# sense is meant ("right" as correct, "digit" as number). Not asked of whole sentences.
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'words-hi-bn.tsv'), encoding='utf8') as file:
    GLOSSARY += [(re.compile(rf"\b({row['en']})\b", re.I), {'en': row['en'], 'hi': composed(row['hi']), 'bn': composed(row['bn']), 'es': '', 'zh': '', 'ar': '', 'short': True}) for row in csv.DictReader(file, delimiter='\t')]


# Words that are only ever here because the English one has a second meaning: abduction, arrest,
# vessel, contracture, girdle, salivary, aortic, pupil, orbital, gaze.
WRONG = {'es': r'secuestro de|¿', 'zh': r'绑架|逮捕|船只|合同', 'hi': r'अपहरण|गिरफ्तार|पोत|अनुबंध|छात्र|लंगोट|बुकमार्क|मैनीक्योर|अदरक',
         'ar': r'الكتائب|كتائب|كتيبة|الهلوس|اختطاف|اعتقال|سفينة|العقود|المداري|مدارية|المدارية|شهواني|المخدرات', 'bn': r'বেশ্যা|অপহরণ|গ্রেপ্তার|গ্রেফতার|জাহাজ|চুক্তি|ছাত্র|বুকমার্ক|গাড়ি|গাড়ি|লবণাক্ত|মহাজাগতিক|আর্কটিক'}
# Diseases that must not turn up unless the English is about them.
INTRUDERS = {'es': r's[ií]filis|viruela|rabia|lepra|diabetes|malaria', 'zh': r'溶血|梅毒|天花|狂犬|麻风|疟疾|麻疹|糖尿病', 'hi': r'सिफलिस|उपदंश|चेचक|रेबीज|कुष्ठ|मलेरिया|खसरा|मधुमेह',
             'ar': r'زهري|جدري|داء الكلب|الجذام|السكري|الملاريا|الحصبة', 'bn': r'সিফিলিস|গুটিবসন্ত|জলাতঙ্ক|কুষ্ঠ|ম্যালেরিয়া|ম্যালেরিয়া|ডায়াবেটিস|ডায়াবেটিস'}
MENTIONED = re.compile(r'h[a]?emoly|syphil|lue[st]|trepon|pox|variola|vaccinia|rabi|hydrophob|lepr|hansen|malaria|plasmod|measl|rube|morbil|diabet|insulin|mody', re.I)
SMALL = set('of the and or with without in to due by a an for from not type is on at as than'.split())
SMALL |= set('de del la las el los y o e con sin por en a al debido का की के को में से और या पर এর ও এবং বা'.split())
words = lambda text: [w for w in re.split(r'[\s\-/,()،.–;:]+', text) if w and not w.isdigit() and w.lower() not in SMALL]


SIGNS = {'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'ε': 'epsilon', 'κ': 'kappa', 'μ': 'micro', 'µ': 'micro', 'æ': 'ae', '≥': 'at least ',
         '≤': 'at most ', '~': 'about ', '‘': "'", '’': "'", '\ufffd': '', '#': '', '_': ' '}

SHOUTED = set('BRAIN NERVE HEART LIVER STEM LARGE CORD BLOOD CELLS COMA SKULL PAIN FEVER COLON EDEMA CELL LEFT SMALL BONE BILE VEIN RIGHT TRACT VEINS RATE TYPE ULCER SPACE DUCT RENAL DUCTS WALL LYMPH '
              'NODES FLUID HUMAN TUMOR VALVE DEATH NODE STATE SINUS CILIA WORMS ACUTE SHORT CHILD HAND TICS ADULT RENIN AGING DISC NODAL GLAND ACID LUNG HEAT LOSS BASAL RAYS HEEL FOOT AORTA VIRUS MOTOR ORAL ORBIT NASAL UPPER'.split())


def tidy(text):
    """The English as the models like it: only signs they can write, and no MeSH-style CAPITAL WORDS."""
    text = re.sub('[\u2010-\u2015]', '-', plain(text))
    text = re.sub('|'.join(SIGNS), lambda m: SIGNS[m[0]], text)
    text = re.sub(r'([ACGT]) ?> ?([ACGT])\b', r'\1 to \2', text)
    text = re.sub(r'> ?=? ?(?=\d)', 'more than ', re.sub(r'< ?=? ?(?=\d)', 'less than ', text))
    ordinary = lambda word: len(word) > 5 or word in SHOUTED or any(pattern.fullmatch(word) for pattern, _ in GLOSSARY)
    return re.sub(r'(?<!\()\b[A-Z]{4,}\b', lambda m: m[0].lower() if ordinary(m[0]) else m[0], text)


# Known wrong senses with one right answer ("arrest": arrested by police -> stopped). Whole words only (Chinese has
# no spaces, so there it is any match), and not when the English also has a word ("unless") that the wrong one could rightly stand for.
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'repairs.tsv'), encoding='utf8') as file:
    REPAIRS = [(row['lang'], re.compile(rf"\b({row['en']})\b", re.I), re.compile(row['unless'] or '(?!)', re.I), re.compile(row['wrong'] if row['lang'] == 'zh' else rf"(?<![\w\u0900-\u09ff])({composed(row['wrong'])})(?![\w\u0900-\u0963\u0966-\u09ff])"), composed(row['right']))
               for row in csv.DictReader(file, delimiter='\t')]


def DOUBLED(match):
    """One of two equal characters goes, unless they end and start a word (前列腺腺癌)."""
    text, end, one = match.string, match.end(), match[1]
    word = one + text[end:end + 1]
    return match[0] if word in ('腺癌', '腺瘤', '腺肉', '腺样', '腺泡', '腺体', '腺鳞', '宫颈', '宫内', '瘤病', '膜炎', '胞浆', '胞质', '栓塞', '全身', '牙齿', '肉瘤') else one


def repair(english, text, lang):
    text = composed(re.sub('\ufffd-?', '', text))
    if lang == 'zh':  # "Chromosome 22 22q11.2"
        text = re.sub(r'(\d+|[XY])号?染色体(?=\1[pq])', '染色体', text)
        text = re.sub(r'(?<=[\u4e00-\u9fff]) (?=[\u4e00-\u9fff])', '', text)
        text = re.sub('([腺宫肺肾脑鼻乳瘤肉膜胞栓牙全能并])\\1', DOUBLED, text)
    if lang == 'bn':
        text = re.sub(r"(?<=[\u0980-\u09ff]) ?' ?স(?=\s)", "'স", text)  # "Parinaud's"
        text = text.replace('\u043e\u043b', 'ল')  # Two Cyrillic letters one model puts inside "poly".
        # "Harmful" is this model's word for both; the other word in the sentence tells which is meant.
        both, benign = re.search('benign', english, re.I) and re.search('malignan', english, re.I), re.search(composed('সৌম্য|বিনয়ী|সৌখিন'), text)
        if both and bool(benign) != bool(re.search('ম্যালিগন্যান্ট', text)):
            text = text.replace('ক্ষতিকারক', 'ম্যালিগন্যান্ট' if benign else 'সৌম্য')
    for language, trigger, unless, wrong, right in REPAIRS:
        if language == lang and trigger.search(english) and not unless.search(english):
            text = wrong.sub(right, text)
    return text


LEFTOVER = re.compile(r'(?<![A-Za-z0-9])(?<![A-Za-z0-9]-)[A-Za-z]?[a-z]{3,}(?![A-Za-z0-9])')


def leftovers(text, long):
    """English words in a translation. In long texts a capital letter means a person or a species."""
    return [w for w in LEFTOVER.findall(text) if len(w) > 4 and not (long and w[0].isupper())]


SOUNDS = [(r'(.)\1', r'\1'), ('^x', 'ز'), ('^a', 'أ'), ('^(eu|ou|o|u)', 'أو'), ('^[ei]', 'إ'), ('e$', ''), ('tion$', 'شن'), ('ph', 'ف'), ('th', 'ث'), ('sh|sch', 'ش'),
          ('ch|ck|kh', 'ك'), ('qu', 'كو'), ('ae|oe|ee|ei|ie', 'ي'), ('oo|ou|eu', 'و'), ('c(?=[eiyي])', 'س'), ('x', 'كس'), ('[ckq]', 'ك'), ('b|p', 'ب'), ('t', 'ت'), ('j', 'ج'), ('d', 'د'),
          ('r', 'ر'), ('z', 'ز'), ('s', 'س'), ('g', 'غ'), ('f|v', 'ف'), ('l', 'ل'), ('m', 'م'), ('n', 'ن'), ('h', 'ه'), ('[ouw]', 'و'), ('[iy]', 'ي'), ('a', 'ا'), ('e', '')]


def spell(word):
    """A rare term or a surname in Arabic letters, by sound. The models invent meanings for these."""
    word = word.lower()
    for sound, letters in SOUNDS:
        word = re.sub(sound, letters, word)
    return word


with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'words-ar.tsv'), encoding='utf8') as file:
    WORDS_AR = {row['en']: row['ar'] for row in csv.DictReader(file, delimiter='\t')}
PHRASES_AR = [(re.compile(rf'(?<![\w-]){re.escape(x)}s?(?!\w)', re.I), x) for x in sorted((x for x in WORDS_AR if ' ' in x or '-' in x), key=len, reverse=True)]
# Other right words for the same thing.
ALSO_AR = {'aneurysm': 'تمدد', 'leukemia': 'سرطان الدم', 'lymphoma': 'الغدد الليمفاوية', 'neuropathy': 'الاعتلال العصبي', 'mitochondrial': 'ميتوكوندريا', 'seizures': 'نوبات',
           'tumor': 'أورام', 'neoplasm': 'أورام', 'disease': 'أمراض', 'disease ': 'داء', 'carcinoma': 'سرطان', 'adenocarcinoma': 'سرطان غدي', 'type': 'نوع', 'metabolic': 'أيض',
           'progressive': 'تقدمي', 'bilateral': 'ثنائي', 'unilateral': 'جانب واحد', 'cataract': 'إعتام عدسة العين', 'neurodevelopmental disorder': 'اضطراب النمو العصبي',
           'intellectual developmental disorder': 'اضطراب النمو الفكري', 'hypotonia': 'نقص التوتر', 'dystrophy': 'ضمور', 'muscular dystrophy': 'ضمور العضلات',
           'hereditary': 'وراثة', 'familial': 'عائلي', 'autosomal dominant': 'جسمي سائد', 'deficiency': 'نقص', 'x-linked': 'مرتبط', 'spastic paraplegia': 'الشلل النصفي التشنجي'}


def terms_ar(english):
    """The known terms in a name with their Arabic: whole phrases first, then the words around them."""
    found, rest = {}, english
    for pattern, phrase in PHRASES_AR:
        if pattern.search(rest):
            found[phrase], rest = re.sub(r' \(.*', '', WORDS_AR[phrase]), pattern.sub(' ', rest)
    found.update({w.lower(): re.sub(r' \(.*', '', WORDS_AR[w.lower()]) for w in re.findall('[A-Za-z]{3,}', rest) if w.lower() in WORDS_AR})
    return found


def stems(text):
    text = re.sub('[أإآ]', 'ا', plain(text)).translate(str.maketrans('ىةؤئ', 'يهوي'))
    return [re.sub('^(?:[وبلفك]?ال|لل)', '', word) for word in re.findall(r'[\u0600-\u06ff]{3,}', text)]


# Where the leading phrase of a name ends, and last words of one that are not its noun.
TAIL = re.compile(r"\s*(?:,| - |\(|\b(?:with|without|due to|of|in|type|caused by|and|or|associated|susceptibility|from|to|by|after|during|secondary|complementation|group|grade|stage|variant|form)\b|\b\d+[A-Z]*\b|\b[IVX]+[A-Z]?\b).*$", re.I)
NOT_NOUNS = set('axonal simplex congenita punctata related complex factor protein stromal sensory motor pigmentosum media tarda inversa herpetiformis gravis erythematosus epithelial developmental multiplex verruciformis lentis planus bifida cerebral combined '
                'major renal cutis skin hair spectrum papillary vitreous biphasic dehydrogenase chromosome disability cell artery limbs anus'.split())
GENERIC = re.compile('^(?:متلازم|مرض|داء|امراض|طيف|مجموع)')


def noun_first(english, text):
    """Arabic puts the noun first: "lung cancer" is "cancer of the lung". None where the noun is not known."""
    own = TAIL.sub('', tidy(english)).strip()
    last = own.split()[-1].lower().rstrip('s') if ' ' in own else ''
    noun = next(((e, a) for e, a in terms_ar(own).items() if e.split()[-1].rstrip('s') == last), None) if last else None
    if not noun or last in NOT_NOUNS:
        return None
    first = stems(text)
    first = ' '.join(first[:2 if first and GENERIC.match(first[0]) and last not in ('syndrome', 'disease') else 1])
    return any(word[:4 if len(word) > 4 else 3] in first for term in (noun[1], ALSO_AR.get(noun[0], noun[1])) for word in stems(term)[:1])


def missing(row, lang):
    """How many of the known terms in an Arabic name are not in its translation; one more for a noun in the wrong place."""
    if lang != 'ar' or len(row['e']) > 150:
        return 0
    own = ' '.join(stems(row['t']))
    has = lambda term: all(word[:4 if len(word) > 4 else 3] in own for word in stems(term))
    return (sum(not has(arabic) and not (english in ALSO_AR and has(ALSO_AR[english])) for english, arabic in terms_ar(row['e']).items())
            + (noun_first(row['e'], row['t']) is False))


PLACES = dict(x.split(':') if ':' in x else (x, x) for x in (
    'lung,thymus,skin,breast,prostate,liver,kidney,heart,colon,rectum,ureter,urethra,bladder,gallbladder,appendix,mediastinum,larynx,pharynx,oropharynx,nasopharynx,hypopharynx,trachea,bronchus,esophagus,stomach,'
    'pancreas,spleen,ovary,uterus,cervix,vagina,vulva,testis,penis,scrotum,anus,nipple,lip,tongue,tonsil,palate,glottis,subglottis,supraglottis,brain,brainstem,cerebellum,cerebrum,retina,iris,choroid,orbit,'
    'conjunctiva,eyelid,bone,skull,spine,pleura,peritoneum,retroperitoneum,duodenum,jejunum,ileum,cecum,ovarian:ovary,uterine:uterus,cervical:cervix,vulvar:vulva,vaginal:vagina,testicular:testis,pancreatic:pancreas,'
    'gastric:stomach,colorectal:colon and rectum,esophageal:esophagus,laryngeal:larynx,endometrial:endometrium,anal:anus,renal:kidney,thymic:thymus,pulmonary:lung,splenic:spleen,epididymal:epididymis,'
    'fallopian tube,salivary gland,major salivary gland,minor salivary gland,thyroid gland,adrenal gland,pituitary gland,parotid gland,submandibular gland,sublingual gland,lacrimal gland,bartholin gland,pineal gland,'
    'parathyroid gland,extrahepatic bile duct,intrahepatic bile duct,bile duct,nasal cavity,oral cavity,ethmoid sinus,maxillary sinus,frontal sinus,paranasal sinus,sphenoid sinus,central nervous system,digestive system,'
    'respiratory system,nervous system,urinary tract,small intestine,large intestine,small intestinal:small intestine,spinal cord,broad ligament,pineal region,ciliary body,soft tissue,peripheral nervous system,'
    'optic nerve,choroid plexus,lymph node,bone marrow,external ear,middle ear,skeletal muscle,uterine corpus,cervix uteri,corpus uteri,uterine ligament,vestibular nerve,reproductive organ,female reproductive organ,male reproductive organ').split(','))
PLACE = '|'.join(sorted(map(re.escape, PLACES), key=len, reverse=True))


def noun_forward(english):
    """The same name in the order Arabic wants: "benign thyroid gland neoplasm" -> "benign neoplasm of the thyroid gland"."""
    inherited = re.match(r'((?:autosomal (?:recessive|dominant)|X-linked)(?: (?:recessive|dominant))?) (?=\S+ ?\S)(.+)$', english, re.I)
    if inherited:
        return f'{noun_forward(inherited[2])}, {inherited[1]}'
    aged = re.match(r'(adult|childhood|pediatric|infantile|juvenile) (.+)$', english, re.I)
    if aged and not re.search(' (?:with|due|of) |-', english):
        return f"{noun_forward(aged[2])} in {dict(adult='adults', infantile='infants', juvenile='adolescents').get(aged[1].lower(), 'children')}"
    placed = re.match(rf'((?:benign|malignant|primary|metastatic|adult|rare|congenital) )?({PLACE}) ([^,(]+?)( \d+.*|,.*| with .*| type .*)?$', english, re.I)
    if placed:
        return f"{placed[1] or ''}{placed[3]} of the {PLACES[placed[2].lower()]}{placed[4] or ''}"
    return english


def compose(english):
    """A name made only of known terms, put together from them: noun first, then its adjectives."""
    parts = re.match(r'([^,(\d]+?)(?: (type ?)?(\d+[A-Z]*|[IVX]+[A-Z]?))?$', english)
    terms = {e: a for e, a in terms_ar(parts[1]).items() if e != 'type'} if parts else {}
    if len(terms) < 2 or re.search('-(?!linked|onset)', english) or set(re.findall('[a-z]+', parts[1].lower())) - set(re.findall('[a-z]+', ' '.join(terms).lower())):
        return ''
    placed = sorted(terms, key=parts[1].lower().find, reverse=True)
    return ' '.join(terms[term].split('|')[0] for term in placed) + (f" {'النوع ' if parts[2] else ''}{parts[3]}" if parts[3] else '')


def order(lang):
    """Arabic names with the noun in the wrong place once more, from English in the order Arabic wants."""
    pool = concurrent.futures.ThreadPoolExecutor(16)

    def one(english):
        best, forward = (9, ''), noun_forward(english)
        for asked, temperature in dict.fromkeys(((forward, 0.0), (english, 0.0), (forward, 0.5), (english, 0.7), (forward, 0.9))):
            text = ask(asked, lang, temperature, terms_ar(asked))
            for text in (text, re.sub('^(.+?)[ -]*(?:ال)?متلازمة ', r'متلازمة \1-', text) if english.lower().endswith('syndrome') else text):
                score = 9 if problem(english, text, lang) else missing({'e': english, 't': text}, lang)
                best = min(best, (score, text), key=lambda pair: pair[0])
            if not best[0]:
                break
        own = compose(english)
        return own if best[0] and own and missing({'e': english, 't': own}, lang) < best[0] else best[1]
    return lambda batch: list(pool.map(one, batch))


def terms(folder, lang):
    """Arabic names once more, by Hy, told the Arabic of every known term. Without that it invents meanings."""
    pool = concurrent.futures.ThreadPoolExecutor(32)

    def one(english):
        best = None
        for temperature in (0.0, 0.5, 0.8):
            text = ask(english, lang, temperature, terms_ar(english))
            row = {'e': english, 't': text}
            score = 9 if problem(english, text, lang) else missing(row, lang)
            if best is None or score < best[0]:
                best = (score, text)
            if not score:
                break
        return best[1]
    return lambda batch: list(pool.map(one, batch))


def again(lang):
    """Short names and symptoms once more, by Hy with the glossary: fewer wrong senses than Marian without context."""
    return hy(lang, ((0.0, True), (0.5, True), (0.0, False)))


def odd_ones(rows, wanted, lang):
    """Names in which a word is translated unlike it is in the other names with that word."""
    best, wanted = {}, set(wanted)
    for row in rows:
        if row['e'] in wanted and usable(row, lang):
            best.setdefault(row['e'], {word[:4] for word in re.findall(r'[\u0900-\u09ff]{3,}', row['t'])})
    total, having = collections.Counter(x for own in best.values() for x in own), collections.defaultdict(list)
    for name in best:
        for word in set(re.findall('[a-z]{4,}', name.lower())):
            having[word].append(name)
    odd = set()
    for names in having.values():
        if len(names) < 4:
            continue
        here = collections.Counter(x for name in names for x in best[name])
        usual = {x for x, n in here.items() if n >= max(2, .12 * len(names)) and n / len(names) > 5 * total[x] / len(best)}
        unlike = [name for name in names if not usual & best[name]]
        if usual and len(unlike) < .4 * len(names):
            odd.update(unlike)
    return odd


def word_table(rows, lang):
    """Single terms, to replace the ones left in English."""
    table = {}
    if lang == 'ar':
        table = {english: arabic for english, arabic in WORDS_AR.items() if english.isalpha()}
    for row in rows:
        if row['e'].isalpha() and not problem(row['e'], row['t'], lang):
            table.setdefault(row['e'].lower(), row['t'].strip(' .।'))
    return table


def fill(english, text, lang, table):
    """A translation with known wrong senses repaired and leftover English words filled in."""
    text = repair(english, text, lang)
    if lang not in ('hi', 'bn', 'ar'):
        return text
    for _ in range(2):  # Twice, for words joined by a hyphen.
        text = LEFTOVER.sub(lambda m: table.get(m[0].lower(), m[0]) if len(m[0]) > 4 else m[0], text)
    if lang == 'ar' and len(leftovers(text, False)) <= max(2, len(words(english)) / 6):
        text = LEFTOVER.sub(lambda m: spell(m[0]) if len(m[0]) > 4 else m[0], text)
    return repair(english, text, lang)  # The words filled in can carry wrong senses too.


def usable(row, lang):
    """Whether a translation may be published. A shorter one was checked sentence by sentence."""
    return bool(row['t']) if row['by'] in ('hand', 'shorter', 'rescue', 'template', 'cause', 'anatomy') else not (unfit if row['by'] == 'indic' else problem)(row['e'], row['t'], lang)


def load(folder, lang):
    """Every translation so far, filled in. """
    path = f'{folder}/{lang}.jsonl'
    rows = [json.loads(line) for line in open(path, encoding='utf8')] if os.path.exists(path) else []
    table = word_table(rows, lang)
    for row in rows:
        row['t'] = fill(row['e'], row['t'], lang, table)
    # The descriptions no engine gets right, written by hand from their first sentence.
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'texts.tsv'), encoding='utf8') as file:
        by_hand = [row for row in csv.DictReader(file, delimiter='\t', quoting=csv.QUOTE_NONE) if row['lang'] == lang]
    return [{'e': row['en'], 't': row['text'], 'by': 'hand', 'bad': None} for row in by_hand] + rows


with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'intruders-bn.tsv'), encoding='utf8') as file:
    INTRUDERS_BN = [(re.compile(rf"(?<![\u0980-\u09ff])({composed(row['bn'])})"), row) for row in csv.DictReader(file, delimiter='\t', quoting=csv.QUOTE_NONE)]


with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'terms-bn.tsv'), encoding='utf8') as file:
    TERMS_BN = [(re.compile(rf"(?<![\w-])(?:{row['en']})(?![\w-])", re.I), row['tell'], re.compile(composed(row['bn']))) for row in csv.DictReader(file, delimiter='\t', quoting=csv.QUOTE_NONE)]


SENTENCE = re.compile(r'.+?(?:[.!?](?=\s+[A-Z]|$)|$)')


def shorten(text, limit=420):
    """The first whole sentences of a description, without reference codes."""
    text = re.sub(r'(?:URL: ?)?https?://\S+', '', text or '')
    text = re.sub(r'\s*\[[^\]]*\]|\s*\([^()]*(?:PMID|MIM)[^()]*\)', '', text)
    text = re.sub(r'\s+', ' ', text).strip()
    out = ''
    for sentence in SENTENCE.findall(text):
        if out and len(out) + len(sentence) > limit:
            break
        out += sentence
    return out.strip()


ORDINALS = {'es': 'primer|segund|tercer|cuart|quint', 'zh': '第一|第二|第三|第四|第五', 'hi': 'पहल|दूसर|तीसर|चौथ|पांचव|पाँचव',
            'ar': 'الأول|الثاني|الثالث|الرابع|الخامس', 'bn': 'প্রথম|দ্বিতীয়|তৃতীয়|চতুর্থ|পঞ্চম'}
# One word here for two in English: bile duct, nervous system, urinary tract, urinary bladder.
COMPOUNDS = {'bn': r'নালী|নালি|তন্ত্র|মেরুদণ্ড|মূত্রাশয়', 'hi': r'नलिका|नली|मूत्राशय|मूत्रमार्ग|मेरुदंड', 'es': r'columna|mieloma', 'ar': r'(?!)'}


def problem(english, text, lang):
    """Why a translation cannot be used, or None."""
    if not text:
        return 'empty'
    numbers = lambda s: collections.Counter(re.findall(r'\d+', s.translate(DIGITS)))
    # Small numbers may be written as words; no other number may appear or go missing.
    changed = (numbers(english) - numbers(text)) + (numbers(text) - numbers(english))
    for n in re.findall(r'\b([1-5])(?:st|nd|rd|th)\b', english):  # "2nd toe", with the number as a word.
        if changed[n] and re.search(composed(ORDINALS[lang].split('|')[int(n) - 1]), composed(text)):
            changed[n] -= 1
    changed = +changed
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
        if lang == 'zh':  # Chinese medical writing keeps the names of the people a condition is called after.
            for name in re.findall(r'\b[A-Z][a-z]+(?:-[A-Z][a-z]+)+|\b[A-Z][a-z]+(?= (?:syndrome|disease|anemia|type|malformation|anomaly))', english):
                text = text.replace(name, '')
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
    if re.search(composed(INTRUDERS[lang]), composed(text)) and not MENTIONED.search(english):
        return 'another disease'
    # A name with fewer words than the English has usually lost one ("dilated", "acquired").
    if lang != 'zh' and len(english) < 80 and not english.endswith('.') and len(words(text)) + len(re.findall(composed(COMPOUNDS[lang]), composed(text))) < len(words(english)):
        return 'lost word'
    simple = plain(text) if lang in ('es', 'ar') else composed(text)
    for english_word, row in GLOSSARY:
        if row[lang] and not ('short' in row and len(english) >= 100) and english_word.search(english) and not re.search(row[lang], simple, re.I):
            return 'glossary: ' + row['en'].split('|')[0]
    return None


def ask(english, lang, temperature=0.0, hints=True):
    """Hints are the first word of each glossary entry, so that has to be a whole word; one Chinese
    character alone is only there for the check (told 皮, the model never writes 皮肤)."""
    words = [(m[0], row[lang].split('|')[0]) for pattern, row in GLOSSARY if '\\w' not in row['en'] and row[lang] and (lang != 'zh' or len(row[lang].split('|')[0]) > 1) and (m := pattern.search(english))][:8] if hints is True else list(hints.items()) if hints else []
    prompt = (ASK_TERM if english.isalpha() else ASK).format(LANGUAGES[lang], english)
    if words:
        prompt = 'Reference the following translations:\n' + '\n'.join(f'{a} translates to {b}' for a, b in words) + '\n\n' + prompt
    body = {'messages': [{'role': 'user', 'content': prompt}], 'temperature': temperature, 'max_tokens': 60 + len(english), 'cache_prompt': True, 'seed': 7}
    request = urllib.request.Request('http://localhost:8131/v1/chat/completions', json.dumps(body).encode(), {'Content-Type': 'application/json'})
    answer = json.load(urllib.request.urlopen(request, timeout=900))['choices'][0]
    return '' if answer['finish_reason'] == 'length' else re.sub(r'[ \t]+', ' ', answer['message']['content']).strip()


def hy(lang, tries=None):
    tries = tries or (((0.0, True), (0.0, False), (0.5, True)) if lang == 'zh' else ((0.0, False), (0.0, True), (0.5, True)))
    pool = concurrent.futures.ThreadPoolExecutor(32)
    plain_first = ((0.0, False), (0.0, True), (0.5, True))

    def one(english):
        for temperature, hints in plain_first if len(english) >= 100 else tries:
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


def marian(lang, choices=1):
    import ctranslate2, sentencepiece
    name, start = MARIAN[lang]
    source, target = (sentencepiece.SentencePieceProcessor(model_file=f'models/{name}/{x}.spm') for x in ('source', 'target'))
    model = ctranslate2.Translator(f'ct2/{name}', device='cpu', inter_threads=4, intra_threads=1, compute_type='int8')

    def best(english, answers):
        """The first answer that passes every check, else one that only has a word left in English."""
        answers = [re.sub(r'\s+', ' ', target.decode(answer)).strip() for answer in answers]
        why = [problem(english, repair(english, answer, lang), lang) for answer in answers]
        for wanted in (None, 'partly English'):
            if wanted in why:
                return answers[why.index(wanted)]
        return answers[0]

    def translate(batch):
        out = model.translate_batch([start + source.encode(x, out_type=str) + ['</s>'] for x in batch], beam_size=max(3, choices),
                                    num_hypotheses=choices, max_batch_size=1024 // choices, batch_type='tokens', max_decoding_length=400)
        return [best(x, o.hypotheses) for x, o in zip(batch, out)]
    return by_sentence(translate)


def nbest(lang):
    return marian(lang, 10)


SYNDROME = {'es': 'síndrome de {}', 'zh': '{}综合征', 'hi': '{} सिंड्रोम', 'ar': 'متلازمة {}', 'bn': '{} সিনড্রোম'}
INHERITED = {
    'autosomal dominant': {'es': 'autosómica dominante', 'zh': '常染色体显性', 'hi': 'ऑटोसोमल डोमिनेंट', 'ar': 'جسمي سائد', 'bn': 'অটোসোমাল ডমিন্যান্ট'},
    'autosomal recessive': {'es': 'autosómica recesiva', 'zh': '常染色体隐性', 'hi': 'ऑटोसोमल रिसेसिव', 'ar': 'جسمي متنحي', 'bn': 'অটোসোমাল রিসেসিভ'},
    'type': {'es': 'tipo', 'zh': '型', 'hi': 'टाइप', 'ar': 'النوع', 'bn': 'টাইপ'}}


def parts(folder, lang):
    """Long names such as "microcephaly-short stature-limb anomalies syndrome", one finding at a time."""
    known = {}
    for row in load(folder, lang):
        if not problem(row['e'], row['t'], lang):
            known.setdefault(row['e'].lower(), row['t'].strip(' .।。'))
    for english, name in INHERITED.items():
        known[english] = name[lang]
    engine = nbest(lang) if lang in MARIAN else hy(lang)

    def split(name):
        syndrome = re.fullmatch(r'(.*\w) syndrome', name)
        body = syndrome[1] if syndrome else name
        pieces = re.split(r'(, (?:and )?| - |-(?=[a-z]{4,})(?!related|linked|like|onset|type|associated|induced|dependent|negative|positive|specific|cell))', body)
        out = []
        for piece in pieces:  # "autosomal recessive 12", "type 2A"
            numbered = re.fullmatch(r'(.*[a-z]) (\d+[A-Za-z]{0,2}|[A-Z])', piece)
            out += [numbered[1], ' ' + numbered[2]] if numbered else [piece]
        return bool(syndrome), out

    is_text = lambda piece: re.search('[A-Za-z]{3}', piece) and not piece.startswith(', ')

    def run(batch):
        names = [split(name) for name in batch]
        new = sorted({x for _, pieces in names for x in pieces if is_text(x) and x.lower() not in known})
        for english, text in zip(new, engine(new) if new else []):
            known[english.lower()] = text.strip(' .।。')
        out = []
        for syndrome, pieces in names:
            text = ''.join(known[x.lower()] if is_text(x) else re.sub('^, and $', ', ', x).replace(',', {'ar': '،', 'zh': '，'}.get(lang, ',')) for x in pieces)
            out.append(SYNDROME[lang].format(text) if syndrome else text)
        return out
    return run


CAUSED = {'es': '{0}, cuando la causa es una mutación en el gen {1}.', 'zh': '由{1}基因突变引起的{0}。', 'hi': '{0}, जिसका कारण {1} जीन में म्यूटेशन (बदलाव) है।',
          'ar': '{0} بسبب طفرة في الجين {1}.', 'bn': '{0}, যার কারণ {1} জিনে মিউটেশন (পরিবর্তন)।'}


def known_names(folder, lang):
    """Every name that has a translation: by people first, then the checked ones."""
    people, known = json.load(open(f'{folder}/people.json', encoding='utf8'))[lang], {}
    for file, part in (('conditions', 'names'), ('symptoms', 'symptoms')):
        items = json.load(open(f'{folder}/sources/{file}.json', encoding='utf8'))
        pairs = items.items() if part == 'symptoms' else ((d['id'], d['name']) for d in items)
        known.update({english.lower(): people[part][id] for id, english in pairs if id in people[part]})
    for row in load(folder, lang):
        if usable(row, lang):
            known.setdefault(row['e'].lower(), row['t'].strip(' .।。'))
    return known


def template(folder, lang):
    """More than a thousand descriptions are one fixed sentence about a condition and a gene."""
    known = known_names(folder, lang)

    def one(text):
        found = re.fullmatch(r'(?:Any|An?) (.+?)(?: \(disease\))? in which the cause of the disease is (?:an? )?(?:mutation|variation|variant)s? in the (\S+) gene\.?', text)
        name = found and known.get(found[1].lower())
        return CAUSED[lang].format(name[0].upper() + name[1:], found[2]) if name else ''
    return lambda batch: [one(text) for text in batch]


def anatomy(folder, lang):
    """Hundreds more only join a kind to a part of the body: "A benign neoplasm that involves the lip."
    Hindi and Bengali put them together from kinds.tsv and parts.tsv, in everyday words."""
    def read(name):
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), name), encoding='utf8') as file:
            rows = csv.DictReader(file, delimiter='\t', quoting=csv.QUOTE_NONE)
            return {english: row[lang] for row in rows for english in row['en'].split('|')}
    kinds, parts = read('kinds.tsv'), read('parts.tsv')
    cells = {'hi': '{} की ऊपरी परत की कोशिकाओं', 'bn': '{} উপরের স্তরের কোষের'}[lang]
    young = {'hi': 'बच्चों में ', 'bn': 'শিশুদের '}[lang]
    pattern = re.compile(
        r'(?:an? |any |the )?(?:rare )?(' + '|'.join(sorted(kinds, key=len, reverse=True)) + r')(?: \(disease\))? '
        r'(?:involving|affecting|occurring in|located in|to|of|(?:that )?(?:arises|arising) from|which (?:involves|affects)|that (?:involves|affects|occurs in|is located in)) '
        r'(?:the )?(epithelial cells of the )?(?:an? |the )?(.+?)( and occurs (?:in|during) (?:children|childhood)| during childhood)?\.?', re.I)

    whose = re.compile(
        r'(?:an? |any )?(' + '|'.join(sorted(kinds, key=len, reverse=True)) + r')(?: \(disease\))? '
        r'(?:that (?:occurs|arises)|occurring|arising) (?:in|during) (?:(children|childhood|a child)|an adult|adults|adulthood)\.?', re.I)
    ages = {'hi': ('वयस्कों', 'बच्चों'), 'bn': ('প্রাপ্তবয়স্কদের', 'শিশুদের')}[lang]

    def one(text):
        found = whose.fullmatch(text)
        if found:
            return f'{ages[bool(found[2])]} {kinds[found[1].lower()]}।'
        found = pattern.fullmatch(text)
        part = found and parts.get(found[3].lower())
        if not part:
            return ''
        return f"{young if found[4] else ''}{cells.format(part) if found[2] else part} {kinds[found[1].lower()]}।"
    return lambda batch: [one(text) for text in batch]


def cause(folder, lang):
    """The same fixed sentence, in place of another engine's try at it."""
    return template(folder, lang)


def short(lang):
    """Hy for the shortest descriptions, where the sentence models guess: "A cancer involving a femur" -> "a woman with cancer"."""
    return hy(lang)


def shorter(folder, lang, engine=None):
    """The last resort for a description: only its sentences that pass every check by themselves.
    The first says what the condition is, so it has to stay, if need be with fewer of its findings."""
    engine = engine or (marian(lang, 4) if lang in MARIAN else hy(lang))
    table = word_table(load(folder, lang), lang)

    def cuts(sentence):
        bare = re.sub(r'\s*\([^()]*\)', '', sentence)
        ends = [m.start() for m in re.finditer(r'[,;] ', bare) if m.start() > 60]
        return list(dict.fromkeys([sentence, bare] + [bare[:end] + '.' for end in reversed(ends)]))[:9]

    def run(batch):
        split = [[x.strip() for x in SENTENCE.findall(text) if x.strip()] for text in batch]
        passes, seen = {}, set()

        def attempt(wanted):
            new = [x for x in dict.fromkeys(wanted) if x not in seen]
            seen.update(new)
            for x, text in zip(new, engine(new) if new else []):
                text = fill(x, text, lang, table)
                if not problem(x, text, lang):
                    passes[x] = text
        attempt(x for sentences in split for x in sentences)
        for first, last in ((1, 2), (2, 5), (5, 9)):  # Shorter first sentences only where the longer ones failed.
            attempt(x for sentences in split if not any(y in passes for y in cuts(sentences[0])) for x in cuts(sentences[0])[first:last])
        out = []
        for sentences in split:
            first = next((passes[x] for x in cuts(sentences[0]) if x in passes), '')
            out.append(' '.join([first] + [passes[x] for x in sentences[1:] if x in passes]) if first else '')
        return out
    return run


def rescue(folder, lang):
    """The same as shorter, asking Hy instead. Not for Arabic, where Hy invents meanings."""
    return shorter(folder, lang, hy(lang))


def intruder(english, text):
    """A disease or part of the body in a Bengali text that the English does not mention, or None."""
    return next((row['bn'].split('|')[0] for own, row in INTRUDERS_BN if own.search(composed(text)) and not re.search(row['en'], english, re.I)), None)


def lost_term(english, text):
    """A term of the English that is not in the Bengali text, or None: "dwarfism" once became "gigantism"."""
    text = composed(text)
    # "Due to aldolase A deficiency" once became "due to aldolase": each one has to be there.
    if len(re.findall(r'deficien|deficit', english, re.I)) > len(re.findall(composed('ঘাটতি|অভাব|স্বল্প|অপর্যাপ্ত|অপ্রতুল|ডেফিসি|কমতি|হ্রাস|কম(?!ব)|হীন'), text)):
        return 'deficiency'
    return next((m[0] for pattern, _, right in TERMS_BN if (m := pattern.search(english)) and not right.search(text)), None)


def unfit(english, text, lang):
    """The checks, with the two that only Bengali has."""
    return problem(english, text, lang) or (lang == 'bn' and ((x := intruder(english, text)) and f'added: {x}' or (x := lost_term(english, text)) and f'lost: {x}')) or None


def indic(lang):
    """IndicTrans2, one sentence at a time: the best answer that passes the checks, else the best."""
    import ctranslate2, sentencepiece
    folder, tags = 'dl/it2', {'bn': ('ben_Beng', 0x80)}[lang]
    source = sentencepiece.SentencePieceProcessor(model_file=f'{folder}/model.SRC')
    model = ctranslate2.Translator(folder, device='cpu', inter_threads=1, intra_threads=4, compute_type='int8')

    def split(text):
        text = re.sub('[’‘]', "'", re.sub('[“”]', '"', text)).replace('–', '-')
        text = re.sub(r"(?<=\w)'(?=s\b)", " '", re.sub(r',(?!\d)', ' , ', re.sub(r"([^\w\s.',\-/])", r' \1 ', text)))
        return ['eng_Latn', tags[0]] + source.encode(re.sub(r'\s+', ' ', re.sub(r'\.$', ' .', text.strip())).strip(), out_type=str)[:250]

    def join(english, pieces):
        """The model writes every language in Devanagari; the Indian scripts sit at the same places in Unicode."""
        text = ''.join(chr(ord(c) + tags[1]) if '\u0900' <= c <= '\u097f' and c not in '।॥' else c for c in ''.join(pieces).replace('▁', ' ')).replace('\u09b5', 'ব')
        text = re.sub(r'([(\[])\s+', r'\1', re.sub(r'\s+([,.;:!?।)\]%])', r'\1', text))
        for mark in '-/':
            if f' {mark} ' not in english:
                text = re.sub(rf' ?{mark} ?', mark, text)
        text = re.sub(r'(?:(?<!\S)|(?<=\())(?:[\u0980-\u09ff]{1,4}\. ?){2,}(?=[\u0980-\u09ff\d]{1,4}\b|\d|\))', lambda m: re.sub(r'\. ?', '', m[0]), text)  # Spelled out: "সি. ও. এল. 2".
        if ':' in english:
            text = re.sub(r'ঃ(?=\s|$)', ':', text)
        return repair(english, re.sub(r'\s+', ' ', text).strip(), lang)

    def attempt(batch, beams):
        out = model.translate_batch([split(x) for x in batch], beam_size=beams, num_hypotheses=beams, max_batch_size=5120 // beams, batch_type='tokens', max_decoding_length=256)
        answers = [[join(x, h) for h in o.hypotheses] for x, o in zip(batch, out)]
        return [(next((text for text in own if not unfit(x, text, lang)), None), own[0]) for x, own in zip(batch, answers)]

    def translate(batch):
        """Where no answer passes, more answers to a plainer sentence: words joined by a slash are often left in English."""
        first = attempt(batch, 5)
        failed = [i for i, (good, _) in enumerate(first) if not good]
        plainer = [re.sub(r'(?<=[a-z]{3})/(?=[a-z]{3})', ' or ', batch[i]) for i in failed]
        again = dict(zip(failed, attempt(plainer, 12) if failed else []))
        return [good or (again[i][0] and not unfit(batch[i], again[i][0], lang) and again[i][0]) or best for i, (good, best) in enumerate(first)]
    return by_sentence(translate)


def main(folder, lang, part, engine, seconds=6900):
    path, good, tried, rows = f'{folder}/{lang}.jsonl', set(), set(), load(folder, lang)
    for row in rows:
        tried.add((row['e'], row['by']))
        if usable(row, lang) and (engine not in ('terms', 'order') or not missing(row, lang)) and engine not in ('again', 'short', 'cause', 'anatomy', 'indic'):
            good.add(row['e'])
    if part == 'words':
        wanted = [w.lower() for row in rows if row['e'] not in good for w in leftovers(row['t'], len(row['e']) >= 130)]
        wanted = [w for w, _ in collections.Counter(wanted).most_common()]
    else:
        wanted = json.load(open(f'{folder}/todo-{lang}.json'))[part]
        if engine == 'again':
            odd = odd_ones(rows, wanted, lang)
            wanted = [name for name in wanted if len(name.split()) <= (4 if part == 'symptoms' else 2) or name in odd]
    if engine == 'cause':
        wanted = [text for text in wanted if 'in which the cause of the disease is' in text]
    if engine == 'anatomy':
        write = anatomy(folder, lang)
        wanted = [text for text in wanted if write([text])[0]]
    if engine == 'short':
        good = {row['e'] for row in rows if row['by'] in ('anatomy', 'cause') and usable(row, lang)}
        wanted = sorted((text for text in wanted if len(text) <= 100 and 'in which the cause of the disease is' not in text), key=len)
    if engine == 'indic':  # The most studied conditions first.
        good = {row['e'] for row in rows if row['by'] in ('hand', 'anatomy', 'cause') and usable(row, lang)}
        studied = {shorten(d['description']): d['associatedTargets']['count'] for d in json.load(open(f'{folder}/sources/conditions.json'))}
        wanted = sorted(wanted, key=lambda text: -studied.get(text, 0))
    todo = [t for t in dict.fromkeys(wanted) if t not in good and (t, engine) not in tried]
    print(lang, part, engine, 'to do', len(todo), 'characters', sum(map(len, todo)), flush=True)
    if not todo:
        return
    run = globals()[engine](folder, lang) if engine in ('parts', 'template', 'cause', 'anatomy', 'shorter', 'rescue', 'terms') else globals()[engine](lang)
    start, bad, chars, size = time.time(), 0, 0, 256
    with open(path, 'a', encoding='utf8') as out:
        for i in range(0, len(todo), size):
            batch = todo[i:i + size]
            for english, text in zip(batch, run([tidy(t) for t in batch])):
                why = ('empty' if not text else None) if engine in ('shorter', 'rescue', 'template', 'cause', 'anatomy') else (unfit if engine == 'indic' else problem)(english, text, lang)
                out.write(json.dumps({'e': english, 't': text, 'by': engine, 'bad': why}, ensure_ascii=False) + '\n')
                bad += bool(why); chars += len(english)
            out.flush()
            print(lang, part, engine, i + len(batch), 'left out', bad, f'{chars / (time.time() - start):.0f} characters/s', flush=True)
            if time.time() - start > float(seconds):
                break


if __name__ == '__main__':
    main(*sys.argv[1:])
