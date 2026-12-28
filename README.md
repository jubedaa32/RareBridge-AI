# RareBridge AI

A search engine for health conditions that people can read in their own language.
Live site: https://jubedaa32.github.io/RareBridge-AI/

The same condition page changes with who is reading:

| Reader | What the page shows |
| --- | --- |
| Myself (default) | Plain words, what to do now, urgent signs, help for the doctor's visit, phone numbers |
| Someone I care for | The above, plus daily care tips and studies that are recruiting |
| My studies | Biology, genetics and research history at one of four reading levels |
| My work | Technical text, gene scores, drug pipeline, trials |

## Run it

There is nothing to build. Browsers do not load JavaScript modules from `file://`, so use a small server:

```bash
npm start
```

Then open http://localhost:8000. Run the checks with `npm test` and `npm run lint`.

GitHub Pages serves the repository as it is.

## Where things are

```
index.html        Page shell
assets/           Logo and illustration
css/              base (colours, spacing, type), components, pages, print
js/main.js        Moves between pages and draws them
js/state.js       Language, reader, reading level, text size
js/config.js      Every outside address, and the corrections endpoint
js/i18n/          One file of text per language
js/services/      Databases, Wikipedia, translation, speech
js/model/         Turns database records into a page model
js/data/          Fabry example page, list of often searched conditions
js/views/         Builds what is on screen
data/i18n/        Translations of every condition, made by tools/build-library
data/audio/       Recordings that the Listen buttons play
tools/            Rebuilds data/i18n (not needed to run the site)
tests/            Unit tests, including one that fails when a condition lacks a translation
```

## Languages

English, Spanish, Simplified Chinese, Hindi, Arabic (right to left) and Bengali.

Every condition page works in all six. Where each part comes from:

- **Interface, sentences around the data, safety advice, doctor phrases and the Alzheimer's guide:**
  `js/i18n/`. Drafted with AI and **still need review by fluent speakers**, ideally medical translators.
- **Condition names, descriptions, symptoms and areas of medicine:** `data/i18n/`, stored with the site,
  so they need no online translator. Translations by people are used first: Orphanet (Spanish), the
  official Human Phenotype Ontology translations (Spanish, Chinese, Arabic) and Wikidata. The rest is
  machine translated, and the page says so. Descriptions are shortened to their first sentences.
- **Introductions for patients:** Wikipedia in the reader's language when it has an article.
- **Study and paper titles** change daily, so they are translated when they scroll into view, by the
  browser or by [MyMemory](https://mymemory.translated.net/), which has a small free daily limit. Past
  it they stay in English and the page says so.
- **Left as scientists write them:** gene symbols, protein names, medicine names and authors.

### Rebuilding data/i18n

`fetch.py`, `plan.py`, `translate.py` and `pack.py` in `tools/build-library/` run in that order; each
explains itself at the top. A machine translation is thrown away if a critical word is missing or wrong,
if a number or a "not" is lost, or if it is half in English. These checks do not replace a fluent
medical reader. The lists they use can all be edited by hand:

| File | What it holds |
| --- | --- |
| `corrections.tsv` | Right names. Overrides everything else, so **this is where to correct a name** |
| `texts.tsv` | Descriptions written by hand, for those no model got right |
| `kinds.tsv`, `parts.tsv` | Hindi and Bengali kinds of disease and body parts, for descriptions such as "A benign neoplasm that involves the lip" |
| `glossary.tsv` | Critical medical words with their accepted translations |
| `words-ar.tsv`, `words-zh.tsv`, `words-hi-bn.tsv` | Words the models are told, and checked against |
| `repairs.tsv` | Wrong senses to replace, such as "vessel" as a ship |

After a change, run `pack.py`. It also lists anything still missing.

To add a language, copy `js/i18n/en.js`, translate it, and add it to both lists in `js/i18n/index.js`.
The tests fail if a string is missing.

## Recordings

The Listen buttons and "Say it in English" play `data/audio/<language>/<file>.mp3` when every text in
that part has a recording. Otherwise the most natural voice on the reader's device reads it.

The recordings are **AI voices, not voice actors**, made once with `tools/audio/generate.py` and stored
with the site. A speech recogniser checked every file. **They still need a fluent listener**:
`tools/audio/checks.csv` puts the least certain ones first.

`tools/audio/script.csv` lists every recorded text with its file name:

- **All six languages:** urgent signs, next steps, care tips, the Alzheimer's guide, the interpreter card
  and the doctor phrases.
- **English and Spanish:** also the introduction, symptoms and medicines on the often searched condition
  pages, for patients and caregivers. `tools/audio/pages.mjs` collects these. Their Wikipedia
  introductions are stored in `data/intros.json`, so the text cannot drift away from its recording.

Everything else is read by the device, and the page says so next to the button: other conditions, the
student and professional pages, and any symptom or medicine list that changed since it was recorded.

### Is the live site up to date?

GitHub Pages publishes `main` about a minute after a merge. Browsers may keep the old files for up to
10 minutes; a hard refresh (Ctrl+Shift+R, or Cmd+Shift+R on a Mac) skips that. The list of recordings is
checked on every visit. To see which voice is used, press Listen: a note appears if it is the device's.
In the browser's developer tools, Network, filter by `mp3`: a recording shows up there, a device voice
does not.

To use a human recording, save it under the same file name. After adding files, run
`node tools/audio/script.mjs index`. A text that is edited later needs a new recording; until then the
device reads it.

## Links

`?disease=<Open Targets id>` or `?q=<English name>` opens a condition. Add `lang=bn` and
`for=patient|caregiver|student|professional` to choose how it opens. The Share button does this.

## Data sources

Open Targets, Human Phenotype Ontology, Europe PMC, ClinicalTrials.gov, Wikipedia and Wikidata.
Spanish rare disease names and definitions: Orphadata, © Orphanet (INSERM), CC BY 4.0, shortened.
Machine translation: Helsinki-NLP OPUS-MT (CC BY 4.0, Apache 2.0) and Tencent Hy-MT3 (Apache 2.0).
Some Arabic medical terms: Wikidata (CC0).

RareBridge AI is for education only. It is not medical advice, and its text has not been clinically reviewed.
Recordings: [Pokka](https://huggingface.co/bgub/pokka) (Apache 2.0) with Kyutai Mimi (CC BY 4.0). Its
voices come from CSTR VCTK (English), Google FLEURS-R (Spanish, Arabic), IISc SYSPIN (Hindi) and
AI4Bharat Rasa (Bengali), all CC BY 4.0, and AISHELL-3 (Mandarin), Apache 2.0.
Stored introductions (`data/intros.json`) and their recordings: Wikipedia contributors, CC BY-SA 4.0,
shortened; each entry links to its article.
