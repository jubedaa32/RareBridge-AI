/* Languages the site offers. To add one: copy en.js, translate it, and add a line here.
   tests/i18n.test.js checks that nothing is missing. */
import en from './en.js';

export const LANGUAGES = {
  en: { name: 'English', english: 'English', speech: 'en-US', wiki: 'simple',
    // The usual card says "I do not speak English well". An English speaker needs one for the opposite situation.
    card: 'Hello. I speak English. I need a medical interpreter, please, to talk with someone who does not speak English.' },
  es: { name: 'Español', english: 'Spanish', speech: 'es-US', wiki: 'es' },
  zh: { name: '中文（简体）', english: 'Chinese', speech: 'zh-CN', wiki: 'zh', machine: 'zh-CN', html: 'zh-Hans', dialects: [['普通话', 'Mandarin Chinese'], ['粤语', 'Cantonese Chinese']] },
  hi: { name: 'हिन्दी', english: 'Hindi', speech: 'hi-IN', wiki: 'hi' },
  ar: { name: 'العربية', english: 'Arabic', speech: 'ar-SA', wiki: 'ar', dir: 'rtl' },
  bn: { name: 'বাংলা', english: 'Bengali', speech: 'bn-BD', wiki: 'bn' }
};

const loaders = {
  es: () => import('./es.js'),
  zh: () => import('./zh.js'),
  hi: () => import('./hi.js'),
  ar: () => import('./ar.js'),
  bn: () => import('./bn.js')
};

let strings = en;
let current = 'en';

export async function setLanguage(code) {
  strings = code === 'en' ? en : (await loaders[code]()).default;
  current = code;
}

export const lang = () => current;
export const language = () => LANGUAGES[current];

const look = (source, key) => key.split('.').reduce((o, part) => o?.[part], source);
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);

/* t('sections.overview'), t('showingOf', { a: 1, b: 2 }). Falls back to English. */
export function t(key, values) {
  const text = look(strings, key) ?? look(en, key);
  return values ? fill(text, values) : text;
}
export const tEnglish = (key, values = {}) => fill(look(en, key), values);
