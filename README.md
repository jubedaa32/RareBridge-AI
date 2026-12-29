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
| `intruders-bn.tsv` | Diseases and body parts that may only be in a Bengali text when the English mentions them |
| `terms-bn.tsv` | Bengali for the terms a description must keep, checked in every new one |
| `repairs.tsv` | Wrong senses to replace, such as "vessel" as a ship |

After a change, run `pack.py`. It also lists anything still missing.

To add a language, copy `js/i18n/en.js`, translate it, and add it to both lists in `js/i18n/index.js`.
The tests fail if a string is missing.

## Recordings

Reading aloud only plays the files in `data/audio/<language>/`. **The device's own voice is never used**
(a test checks this). A Listen button appears when everything in its section has a recording, and is
hidden otherwise. Medicine names are shown in English everywhere, so they share one English recording.

| What | Recorded |
| --- | --- |
| Urgent signs, next steps, care tips, interpreter card, doctor phrases | Every condition, six languages |
| What it is, symptoms, treatments: the eight conditions on the home page | Every reader, six languages |
| What it is, symptoms, treatments: all other conditions | **Not yet**, so no Listen button |

The recordings are **AI voices, not voice actors**, made once with `tools/audio/generate.py` and stored
with the site. A speech recogniser checked every file. **They still need a fluent listener**:
`tools/audio/checks.csv` puts the least certain ones first.

1. `tools/audio/audit.mjs` opens the pages and lists every section without a recording. Run it now and
   then: symptoms and medicines come from a live database, and a new one has no recording.
2. With `--write` it saves the texts in `pages.json`. `node tools/audio/script.mjs` then lists all texts,
   with their file names, in `script.csv`.
3. `python tools/audio/generate.py` records what is missing, and `node tools/audio/script.mjs index`
   publishes it.

To use a human recording, save it under the same file name. A text that is edited needs a new recording.
Wikipedia introductions of the home page conditions are stored in `data/intros.json`, so the text cannot
drift away from its recording.

### Is the live site up to date?

GitHub Pages publishes `main` about a minute after a merge. Browsers may keep the old files for up to
10 minutes; a hard refresh (Ctrl+Shift+R, or Cmd+Shift+R on a Mac) skips that. The list of recordings is
checked on every visit. In the browser's developer tools, Network, filter by `mp3` to see them play.

## Links

`?disease=<Open Targets id>` or `?q=<English name>` opens a condition. Add `lang=bn` and
`for=patient|caregiver|student|professional` to choose how it opens. The Share button does this.

## Data sources

Open Targets, Human Phenotype Ontology, Europe PMC, ClinicalTrials.gov, Wikipedia and Wikidata.
Spanish rare disease names and definitions: Orphadata, © Orphanet (INSERM), CC BY 4.0, shortened.
Machine translation: Helsinki-NLP OPUS-MT (CC BY 4.0, Apache 2.0), Tencent Hy-MT3 (Apache 2.0) and, for the Bengali descriptions, AI4Bharat IndicTrans2 (MIT, the CTranslate2 copy by Adalat AI).
Some Arabic medical terms: Wikidata (CC0).

RareBridge AI is for education only. It is not medical advice, and its text has not been clinically reviewed.
Recordings: [Pokka](https://huggingface.co/bgub/pokka) (Apache 2.0) with Kyutai Mimi (CC BY 4.0). Its
voices come from CSTR VCTK (English), Google FLEURS-R (Spanish, Arabic), IISc SYSPIN (Hindi) and
AI4Bharat Rasa (Bengali), all CC BY 4.0, and AISHELL-3 (Mandarin), Apache 2.0.
Stored introductions (`data/intros.json`) and their recordings: Wikipedia contributors, CC BY-SA 4.0,
shortened; each entry links to its article.
