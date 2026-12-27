/* Horizontal bars in one colour. Every bar carries its name and value as text, so nothing
   depends on colour or on hovering. rows: [{ label, detail, value, max, text, extra }] */
import { h } from '../lib/dom.js';

export function barList(rows) {
  const largest = Math.max(...rows.map((r) => r.value), 0) || 1;
  return h('ul', { class: 'bars' }, rows.map((r) => {
    const fill = h('span');
    fill.style.inlineSize = `${(100 * r.value) / (r.max || largest)}%`;
    return h('li', { title: `${r.label}: ${r.text}` },
      h('div', { class: 'bar-label' }, h('strong', null, r.label), r.detail && h('span', { lang: 'en', dir: 'ltr' }, r.detail)),
      h('div', { class: 'bar', 'aria-hidden': 'true' }, fill),
      h('span', { class: 'bar-value' }, r.text),
      r.extra && h('div', { class: 'bar-extra' }, r.extra));
  }));
}
