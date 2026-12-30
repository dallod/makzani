/**
 * كشف حساب تاجر — كل حركاته من أول حركة مسجّلة، بفترة اختيارية ورصيد تراكمي.
 *
 * الرصيد هنا بوحدات المخزون (موجب = في ذمّة التاجر، سالب = عنده رصيد).
 * لا مبالغ ولا أسعار: مخزن توريدات.
 */

import { h, render as renderInto, ltr } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { badge, emptyState, alertBox } from '../components/ui.js';
import { getCustomer } from '../repositories/customers.js';
import { listMovements, MOVEMENT } from '../repositories/inventory.js';
import { formatInt, initials } from '../utils/format.js';
import { BOX, formatBase, boxHint } from '../utils/units.js';
import { formatAmount } from '../utils/format.js';
import { settings } from '../repositories/settings.js';
import { formatDate, dayKey, isDayKey } from '../utils/dates.js';
import { navigate } from '../router.js';

const TYPE_LABEL = {
  [MOVEMENT.OUT]: 'صرف',
  [MOVEMENT.RETURN]: 'مرتجع',
  [MOVEMENT.IN]: 'استلام',
  [MOVEMENT.CANCEL]: 'إلغاء',
  [MOVEMENT.COUNT]: 'جرد',
  [MOVEMENT.DAMAGE]: 'تلف',
  [MOVEMENT.INITIAL]: 'رصيد افتتاحي',
};

const TYPE_TONE = {
  [MOVEMENT.OUT]: 'blue',
  [MOVEMENT.RETURN]: 'amber',
  [MOVEMENT.IN]: 'green',
  [MOVEMENT.COUNT]: 'gray',
};

/** يحوّل 30/12/2026 إلى 2026-12-30 (أو '' إن كان غير مكتمل) */
function parseMasked(text) {
  const match = String(text || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return '';
  const [, d, m, y] = match;
  const day = Number(d); const month = Number(m);
  if (day < 1 || day > 31 || month < 1 || month > 12) return '';
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function toMasked(dayKey) {
  const [y, m, d] = String(dayKey || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : '';
}

/** حقل تاريخ بقناع يوم/شهر/سنة — لا يتبع لغة الجهاز */
function maskedDateField({ label, value, onChange }) {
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

  return h('div', { class: 'field' }, h('label', { class: 'field__label', text: label }), input);
}

export async function render(context) {
  const customer = await getCustomer(context.params.id);
  if (!customer) {
    return emptyState({ iconName: 'customers', title: 'التاجر غير موجود', text: 'ربما حُذف. ارجع لقائمة التجار.' });
  }

  const movements = (await listMovements(1000))
    .filter((movement) => movement.customerId === customer.id)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

  const symbol = settings().currencySymbol;
  const firstDay = movements.length > 0 ? dayKey(new Date(movements[0].createdAt)) : dayKey(new Date());
  const state = { from: firstDay, to: dayKey(new Date()) };

  const bodyHost = h('div', { class: 'stack', style: { gap: '8px' } });

  function inPeriod(movement) {
    const key = movement.dayKey || dayKey(new Date(movement.createdAt));
    if (state.from && key < state.from) return false;
    if (state.to && key > state.to) return false;
    return true;
  }

  function draw() {
    // رصيد افتتاحي = صافي ما قبل بداية الفترة
    const before = movements.filter((movement) => {
      const key = movement.dayKey || dayKey(new Date(movement.createdAt));
      return state.from && key < state.from;
    });
    let running = before.reduce((sum, movement) => sum + movement.quantity, 0);

    const rows = movements.filter(inPeriod);
    const totalOut = rows.filter((movement) => movement.quantity < 0).reduce((sum, m) => sum + Math.abs(m.quantity), 0);
    const totalValue = rows.reduce((sum, m) => sum + (m.lineValueMinor || 0), 0);
    const totalIn = rows.filter((movement) => movement.quantity > 0).reduce((sum, m) => sum + m.quantity, 0);

    const parts = [];

    parts.push(h('div', { class: 'pcard' },
      h('div', null,
        h('div', { class: 'pcard__name' }, h('span', { class: 'avatar avatar--sm', text: initials(customer.name) }), ' ', customer.name),
        h('div', { class: 'pcard__sku' }, ltr(customer.phone || '—')),
        h('div', { class: 'pcard__meta' },
          badge(`تاجر منذ ${formatDate(customer.createdAt, 'DD/MM/YYYY')}`, 'gray'),
          h('span', { class: 'pcard__qty', text: `${movements.length} حركة` })
        )
      ),
      h('div', { class: 'pcard__acts' },
        h('div', { style: { 'text-align': 'center' } },
          h('div', { class: 'pcard__sku', text: 'الرصيد' }),
          h('div', { class: 'pcard__name' }, ltr(String(running + rows.reduce((s, m) => s + m.quantity, 0))), h('span', { class: 'pcard__sku', text: ' وحدة' }))
        )
      )
    ));

    // الفترة — قناع يوم/شهر/سنة موحّد مع باقي التواريخ
    parts.push(h('div', { class: 'stmt__filter' },
      maskedDateField({ label: 'من', value: state.from, onChange: (value) => { state.from = value; draw(); } }),
      maskedDateField({ label: 'إلى', value: state.to, onChange: (value) => { state.to = value; draw(); } })
    ));

    parts.push(h('div', { class: 'stmt__sums' },
      h('div', { class: 'stmt__sum' }, h('span', { class: 'stmt__sum-label', text: 'صرف' }), h('span', { class: 'stmt__sum-value', text: formatInt(totalOut) })),
      h('div', { class: 'stmt__sum' }, h('span', { class: 'stmt__sum-label', text: 'مرتجع' }), h('span', { class: 'stmt__sum-value', text: formatInt(totalIn) })),
      h('div', { class: 'stmt__sum' }, h('span', { class: 'stmt__sum-label', text: 'القيمة' }), h('span', { class: 'stmt__sum-value' }, ltr(formatAmount(totalValue)), ` ${symbol}`))
    ));

    if (rows.length === 0) {
      parts.push(emptyState({
        iconName: 'history',
        title: 'لا حركات في هذه الفترة',
        text: 'غيّر التاريخ أو اصرف بضاعة لهذا التاجر من شاشة الصرف.',
      }));
      renderInto(bodyHost, ...parts);
      return;
    }

    if (running !== 0) {
      parts.push(h('div', { class: 'stmt__row stmt__row--opening' },
        h('span', { class: 'stmt__date', text: formatDate(state.from, 'DD/MM/YYYY') }),
        h('span', { class: 'stmt__name', text: 'رصيد افتتاحي' }),
        h('span', { class: 'stmt__bal' }, ltr(String(running)))
      ));
    }

    for (const movement of rows) {
      running += movement.quantity;
      const sign = movement.quantity > 0 ? '+' : '−';
      parts.push(h('div', { class: 'stmt__row' },
        h('span', { class: 'stmt__date', text: formatDate(movement.createdAt, 'DD/MM/YYYY') }),
        h('div', { class: 'stmt__main' },
          h('div', { class: 'stmt__name' }, h('span', { text: movement.productName }),
            h('span', { class: 'line__code', text: movement.codeAtMovement || movement.code || '' })),
          h('div', { class: 'stmt__meta' },
            badge(TYPE_LABEL[movement.type] || movement.type, TYPE_TONE[movement.type] || 'gray'),
            h('span', { class: 'stmt__qty' }, movement.enteredUnit === BOX && movement.unitsPerBox
              ? `${sign}${formatInt(movement.enteredQty)} صندوق = ${formatInt(Math.abs(movement.quantity))} ${movement.unit || 'قطعة'}`
              : `${sign}${formatInt(Math.abs(movement.quantity))} ${movement.unit || 'قطعة'}`)
          )
        ),
        h('span', { class: 'stmt__bal' }, ltr(String(running)))
      ));
    }

    renderInto(bodyHost, ...parts);
  }

  draw();

  return h('div', { class: 'stack' },
    h('div', { class: 'page__head' },
      h('button', {
        class: 'btn btn--ghost',
        attrs: { type: 'button' },
        on: { click: () => navigate('/parties') },
      }, icon('chevronRight'), h('span', { text: 'العملاء' })),
      h('div', { class: 'page__actions' },
        h('a', { class: 'btn btn--primary', href: '#/issue' }, h('span', { text: 'صرف لهذا التاجر' }), icon('package'))
      )
    ),
    bodyHost
  );
}
