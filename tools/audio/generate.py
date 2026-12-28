"""Makes AI-voiced recordings of the texts in script.csv that have none yet.

    pip install pokka-tts faster-whisper        (and ffmpeg)
    node tools/audio/script.mjs && python tools/audio/generate.py [language ...]
    node tools/audio/script.mjs index

Every take is written down again by a speech recogniser and compared with the text. Takes that
differ are repeated and the closest one is kept. checks.csv lists the results, worst first: the
recogniser also makes mistakes, so a fluent speaker should listen to the first lines."""
import csv
import difflib
import fcntl
import os
import re
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel
from pokka import PokkaTTS

HERE = Path(__file__).parent
AUDIO = HERE.parent.parent / 'data' / 'audio'
VOICES = {'en': 'en-us-f2', 'es': 'es', 'zh': 'zh', 'hi': 'hi', 'ar': 'ar', 'bn': 'bn'}
EARS = {**dict.fromkeys(['en', 'es', 'zh', 'hi', 'ar'], 'deepdml/faster-whisper-large-v3-turbo-ct2'),  # faster
        'bn': 'SayedShaun/bengali-whisper-medium-ct2'}  # the general model is weak in Bengali
PROMPTS = {'zh': '以下是普通话的句子，用简体中文书写。'}  # otherwise it often writes traditional characters
TAKES = 5
GOOD = 0.97
# Numbers written out as they are said, the emergency number digit by digit, and spaces that make
# the Chinese voice pronounce a word clearly. The Hindi voice stays silent if a text starts with एंज़ाइम.
SAID = {
    'en': {'911': 'nine one one', ' (Galafold)': ', Galafold', ' (Fabrazyme)': ', Fabrazyme'},
    'es': {'911': 'nueve uno uno', 'B12': 'be doce', 'α': 'alfa', 'Ictericia': 'La ictericia', 'Micrografia': 'Micrografía', ' (Galafold)': ', Galafold', ' (Fabrazyme)': ', Fabrazyme'},
    'zh': {'911': '九幺幺', 'B12': 'B十二', '1型': '一型', '2型': '二型', '收缩压': '收缩 压', '留意变化': '留意 变化', '在熟悉的地方': '在 熟悉的地方，'},
    'hi': {'911': 'नौ एक एक', 'एंज़ाइम की कम': 'इस एंज़ाइम की कम', 'B12': 'बी बारह'},
    'ar': {'911': 'تسعة واحد واحد', 'B12': 'بي اثنا عشر'},
    'bn': {'911': 'নয় এক এক', 'B12': 'বি বারো'}
}


def spelled(text):
    text = unicodedata.normalize('NFKC', text).lower()
    text = re.sub('[\u064b-\u0652\u0640]', '', text)  # Arabic vowel marks are optional
    text = re.sub('[أإآ]', 'ا', text).replace('ى', 'ي').replace('ة', 'ه')
    text = re.sub('[\u093c\u09bc]', '', text).replace('\u0901', '\u0902')  # Hindi and Bengali dots
    return ''.join(c for c in text if unicodedata.category(c)[0] in 'LMN')


# Hindi spellings that sound the same or nearly so: the recogniser mixes them up.
SAME = str.maketrans({'ी': 'ि', 'ू': 'ु', 'ण': 'न', 'ँ': 'ं', 'ई': 'इ', 'ऊ': 'उ', 'ॉ': 'ा', 'ष': 'श'})


def plain(text):
    return spelled(text).translate(SAME)


def said(text, lang):
    if lang == 'zh':  # a pause between a symptom and how often it occurs
        text = text.replace(' ', '，')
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


def matches(texts, heard):
    """How well each text is found, in order, in one transcript of them all."""
    wanted, got = [plain(t) for t in texts], plain(heard)
    blocks = difflib.SequenceMatcher(None, ''.join(wanted), got, autojunk=False).get_matching_blocks()
    scores, start = [], 0
    for text in wanted:
        end = start + len(text)
        parts = [(max(m.a, start), min(m.a + m.size, end), m.b - m.a) for m in blocks if m.a < end and m.a + m.size > start]
        found = sum(stop - begin for begin, stop, _ in parts)
        span = parts[-1][1] + parts[-1][2] - parts[0][0] - parts[0][2] if parts else 0
        scores.append(2 * found / ((len(text) + span) or 1))
        start = end
    return scores


def right_length(wave, rate, text, lang):
    """False when the voice was cut short, or rambled on."""
    seconds = len(wave) / rate
    return (0.12 if lang == 'zh' else 0.05) * min(len(text), 14) <= seconds <= (0.5 if lang == 'zh' else 0.2) * len(said(text, lang)) + 1.5


def main():
    wanted = sys.argv[1:] or list(VOICES)
    with open(HERE / 'script.csv', encoding='utf-8-sig') as f:
        rows = [r for r in csv.DictReader(f) if r['language'] in wanted and not (AUDIO / r['language'] / r['file']).exists()]
    checks = HERE / 'checks.csv'
    tts = PokkaTTS.from_pretrained('bgub/pokka', variant='pokka', backend='cpu')
    rate = tts.SAMPLE_RATE
    ears = {}

    def listen(waves, lang):
        name = EARS.get(lang, 'large-v3')
        ear = ears[name] = ears.get(name) or WhisperModel(name, device='cpu', compute_type='int8', cpu_threads=os.cpu_count())
        gap = np.zeros(int(0.7 * rate), dtype=np.float32)
        tape = Path(tempfile.gettempdir()) / f'generate-{os.getpid()}.mp3'
        save(np.concatenate([part for wave in waves for part in (np.asarray(wave, dtype=np.float32), gap)]), rate, tape)
        segments, _ = ear.transcribe(load(tape), language=lang, beam_size=2, without_timestamps=lang == 'bn', initial_prompt=PROMPTS.get(lang))
        tape.unlink()
        return ' '.join(s.text for s in segments).strip()

    def take(text, lang, number):
        return tts.generate(said(text, lang), lang=lang, voice=VOICES[lang], temp=0.25 + 0.05 * number)[0]

    def twice(text, lang, number):
        """A single word is easily cut short: says it twice and keeps the second one."""
        line = said(text, lang)
        wave = np.asarray(tts.generate(f'{line} {line}', lang=lang, voice=VOICES[lang], temp=0.25 + 0.05 * number)[0], dtype=np.float32)
        step = rate // 50
        loud = np.array([np.abs(wave[i:i + step]).max() for i in range(0, len(wave), step)])
        middle = range(len(loud) * 3 // 10, len(loud) * 7 // 10)
        pause = min(middle, key=lambda i: loud[max(i - 4, 0):i + 5].mean(), default=0)
        return wave[pause * step:]

    def keep(row, wave, score, heard):
        save(wave, rate, AUDIO / row['language'] / row['file'])
        note(checks, {'language': row['language'], 'file': row['file'], 'match': f'{score:.2f}', 'text': row['text'], 'heard': heard})
        print(f"{row['language']} {score:.2f} {row['text'][:60]} | {heard[:60]}", flush=True)

    def finish(group):
        """The recogniser takes as long for one word as for 30 seconds, so short takes are checked together."""
        if not group:
            return
        lang = group[0][0]['language']
        heard = listen([wave for _, wave in group], lang)
        scores = matches([said(row['text'], lang) for row, _ in group], heard)
        for (row, wave), score in zip(group, scores):
            text = row['text']
            if score >= (0.92 if len(text) > 25 else GOOD) and right_length(wave, rate, text, lang):
                keep(row, wave, score, f'(checked with {len(group) - 1} others)')
                continue
            best = (-1, None, '')
            for number in range(3 if text.isascii() and len(text) <= 30 else TAKES):
                wave = wave if number == 0 else (twice if len(text) <= 30 and number > 1 else take)(text, lang, number)
                heard = listen([wave], lang)
                score = max(likeness(text, heard), likeness(said(text, lang), heard)) / (1 if right_length(wave, rate, text, lang) else 4)
                if score > best[0]:
                    best = (score, wave, heard)
                if score >= GOOD or (number and best[0] >= 0.9):  # small spelling differences are the recogniser's
                    break
            keep(row, best[1], best[0], best[2])

    group, length = [], 0
    for row in rows:
        wave = take(row['text'], row['language'], 0)
        seconds = len(wave) / rate + 0.7
        if group and (length + seconds > 28 or group[0][0]['language'] != row['language']):
            finish(group)
            group, length = [], 0
        group.append((row, wave))
        length += seconds
    finish(group)


def note(checks, result):
    """Adds a result to checks.csv. Several copies of this script may run at once, one per language."""
    with open(checks.with_suffix('.lock'), 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        done = {}
        if checks.exists():
            with open(checks, encoding='utf-8-sig') as f:
                done = {(r['language'], r['file']): r for r in csv.DictReader(f)}
        done[result['language'], result['file']] = result
        with open(checks, 'w', encoding='utf-8-sig', newline='') as f:
            out = csv.DictWriter(f, ['language', 'file', 'match', 'text', 'heard'])
            out.writeheader()
            out.writerows(sorted(done.values(), key=lambda r: float(r['match'])))


if __name__ == '__main__':
    main()
