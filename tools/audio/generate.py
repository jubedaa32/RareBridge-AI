"""Makes AI-voiced recordings of the texts in script.csv that have none yet.

    pip install pokka-tts faster-whisper        (and ffmpeg)
    node tools/audio/script.mjs && python tools/audio/generate.py [language ...]
    node tools/audio/script.mjs index

Every take is written down again by a speech recogniser and compared with the text. Takes that
differ are repeated and the closest one is kept. checks.csv lists the results, worst first: the
recogniser also makes mistakes, so a fluent speaker should listen to the first lines."""
import csv
import difflib
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel
from pokka import PokkaTTS

HERE = Path(__file__).parent
AUDIO = HERE.parent.parent / 'data' / 'audio'
VOICES = {'en': 'en-us-f2', 'es': 'es', 'zh': 'zh', 'hi': 'hi', 'ar': 'ar', 'bn': 'bn'}
EARS = {'en': 'deepdml/faster-whisper-large-v3-turbo-ct2', 'es': 'deepdml/faster-whisper-large-v3-turbo-ct2',  # faster
        'bn': 'SayedShaun/bengali-whisper-medium-ct2'}  # the general model is weak in Bengali
PROMPTS = {'zh': '以下是普通话的句子，用简体中文书写。'}  # otherwise it often writes traditional characters
TAKES = 8
GOOD = 0.97
# Numbers written out as they are said, the emergency number digit by digit, and spaces that make
# the Chinese voice pronounce a word clearly.
SAID = {
    'en': {'911': 'nine one one', ' (Galafold)': ', Galafold', ' (Fabrazyme)': ', Fabrazyme'},
    'es': {'911': 'nueve uno uno', 'B12': 'be doce', 'α': 'alfa', 'Ictericia': 'La ictericia', 'Micrografia': 'Micrografía', ' (Galafold)': ', Galafold', ' (Fabrazyme)': ', Fabrazyme'},
    'zh': {'911': '九幺幺', 'B12': 'B十二', '留意变化': '留意 变化', '在熟悉的地方': '在 熟悉的地方，'},
    'hi': {'911': 'नौ एक एक', 'B12': 'बी बारह'},
    'ar': {'911': 'تسعة واحد واحد', 'B12': 'بي اثنا عشر'},
    'bn': {'911': 'নয় এক এক', 'B12': 'বি বারো'}
}


def plain(text):
    text = unicodedata.normalize('NFKC', text).lower()
    text = re.sub('[\u064b-\u0652\u0640]', '', text)  # Arabic vowel marks are optional
    text = re.sub('[أإآ]', 'ا', text).replace('ى', 'ي').replace('ة', 'ه')
    text = re.sub('[\u093c\u09bc]', '', text).replace('\u0901', '\u0902')  # Hindi and Bengali dots
    return ''.join(c for c in text if unicodedata.category(c)[0] in 'LMN')


def said(text, lang):
    for written, spoken in SAID[lang].items():
        text = text.replace(written, spoken)
    # Without a full stop the voice sometimes adds a sound at the end.
    return text if text[-1] in '.!?؟।。:：' else text + {'zh': '。', 'hi': '।', 'bn': '।'}.get(lang, '.')


def likeness(a, b):
    return difflib.SequenceMatcher(None, plain(a), plain(b), autojunk=False).ratio()


def save(wave, rate, path):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', '-',
                    '-af', 'loudnorm=I=-18:TP=-2', '-ar', '24000', '-b:a', '48k', str(path)],
                   input=np.asarray(wave, dtype=np.float32).tobytes(), check=True)


def load(path):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(path), '-f', 'f32le', '-ar', '16000', '-ac', '1', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def main():
    wanted = sys.argv[1:] or list(VOICES)
    with open(HERE / 'script.csv', encoding='utf-8-sig') as f:
        rows = [r for r in csv.DictReader(f) if r['language'] in wanted]
    checks = HERE / 'checks.csv'
    done = {}
    if checks.exists():
        with open(checks, encoding='utf-8-sig') as f:
            done = {(r['language'], r['file']): r for r in csv.DictReader(f)}
    tts = PokkaTTS.from_pretrained('bgub/pokka', variant='pokka', backend='cpu')
    ears = {}
    for n, row in enumerate(rows, 1):
        lang, text = row['language'], row['text']
        path = AUDIO / lang / row['file']
        if path.exists():
            continue
        name = EARS.get(lang, 'large-v3')
        ear = ears[name] = ears.get(name) or WhisperModel(name, device='cpu', compute_type='int8')
        best = (-1, None, '')
        for take in range(TAKES if len(text) > 30 or lang not in ('en', 'es') else 6):  # it cannot spell most medicines anyway
            wave, _ = tts.generate(said(text, lang), lang=lang, voice=VOICES[lang], temp=0.25 + 0.05 * take)
            save(wave, tts.SAMPLE_RATE, path.with_suffix('.tmp.mp3'))
            segments, _ = ear.transcribe(load(path.with_suffix('.tmp.mp3')), language=lang, beam_size=2, without_timestamps=lang == 'bn',
                                         initial_prompt=PROMPTS.get(lang))
            heard = ' '.join(s.text for s in segments).strip()
            score = max(likeness(text, heard), likeness(said(text, lang), heard))
            if len(wave) / tts.SAMPLE_RATE < 0.05 * min(len(text), 14):  # cut short
                score /= 4
            if score > best[0]:
                best = (score, wave, heard)
            if score >= GOOD:
                break
        path.with_suffix('.tmp.mp3').unlink()
        save(best[1], tts.SAMPLE_RATE, path)
        done[lang, row['file']] = {'language': lang, 'file': row['file'], 'match': f'{best[0]:.2f}', 'text': text, 'heard': best[2]}
        print(f'{n}/{len(rows)} {lang} {best[0]:.2f} takes={take + 1} {text[:60]} | {best[2][:60]}', flush=True)
        with open(checks, 'w', encoding='utf-8-sig', newline='') as f:
            out = csv.DictWriter(f, ['language', 'file', 'match', 'text', 'heard'])
            out.writeheader()
            out.writerows(sorted(done.values(), key=lambda r: float(r['match'])))


if __name__ == '__main__':
    main()
