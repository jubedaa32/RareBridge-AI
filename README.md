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
tests/            Unit tests
```

## Languages

English, Spanish, Simplified Chinese, Hindi, Arabic (right to left) and Bengali.

- **Interface, safety advice, doctor phrases and the Alzheimer's guide** are stored in `js/i18n/`.
  They were drafted with AI and **still need review by fluent speakers**, ideally medical translators.
- **Introductions** come from Wikipedia in the reader's language.
- **Everything else** exists only in English in the databases. It is translated by the browser when
  a model is already on the device, or else by [MyMemory](https://mymemory.translated.net/). MyMemory's
  free service has a small daily limit. Past it, text stays in English and the page says so.

To add a language, copy `js/i18n/en.js`, translate it, and add it to both lists in `js/i18n/index.js`.
The tests fail if a string is missing.

## Links

`?disease=<Open Targets id>` or `?q=<English name>` opens a condition. Add `lang=bn` and
`for=patient|caregiver|student|professional` to choose how it opens. The Share button does this.

## Data sources

Open Targets, Human Phenotype Ontology, Europe PMC, ClinicalTrials.gov, Wikipedia and Wikidata.

RareBridge AI is for education only. It is not medical advice, and its text has not been clinically reviewed.
