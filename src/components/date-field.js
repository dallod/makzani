/** حقل تاريخ بقناع يوم/شهر/سنة — لا يتبع لغة الجهاز (مفيش 12/30/2026) */

import { h } from '../utils/dom.js';

export function parseMasked(text) {
  const match = String(text || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return '';
  const [, d, m, y] = match;
  const day = Number(d); const month = Number(m);
  if (day < 1 || day > 31 || month < 1 || month > 12) return '';
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function toMasked(dayKey) {
  const [y, m, d] = String(dayKey || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : '';
}

export function maskedDateField({ label, value, onChange, hint }) {
  const input = h('input', {
    class: 'input',
    type: 'text',
    inputmode: 'numeric',
    placeholder: 'يوم/شهر/سنة',
    value: toMasked(value),
    attrs: { 'aria-label': label, maxlength: '10', dir: 'ltr' },
  });

  input.addEventListener('input', () => {
    const digits = input.value.replace(/\D/g, '').slice(0, 8);
    let out = digits.slice(0, 2);
    if (digits.length > 2) out += '/' + digits.slice(2, 4);
    if (digits.length > 4) out += '/' + digits.slice(4, 8);
    input.value = out;
    const parsed = parseMasked(out);
    if (parsed) onChange(parsed);
  });

  return h('div', { class: 'field' },
    h('label', { class: 'field__label', text: label }),
    input,
    hint ? h('p', { class: 'field__hint', text: hint }) : null);
}
