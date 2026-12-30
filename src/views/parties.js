/**
 * التجار — قائمة الهاتف: كل تاجر كسجل دائم، مع آخر حركة ورصيده التراكمي.
 * الضغط على التاجر يفتح كشف حسابه (statement.js).
 */

import { h, render as renderInto, ltr, debounce } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { badge, emptyState, searchField } from '../components/ui.js';
import { openModal, toastOk, toastError } from '../components/feedback.js';
import { listCustomers, createCustomer } from '../repositories/customers.js';
import { listMovements, MOVEMENT } from '../repositories/inventory.js';
import { formatInt, initials } from '../utils/format.js';
import { formatDate, relativeDayLabel, dayKey } from '../utils/dates.js';
import { notifyDataChanged } from '../state/store.js';
import { navigate, refresh } from '../router.js';

const TYPE_LABEL = {
  [MOVEMENT.OUT]: 'صرف',
  [MOVEMENT.RETURN]: 'مرتجع',
  [MOVEMENT.IN]: 'استلام',
};

export async function render() {
  const [customers, movements] = await Promise.all([listCustomers(), listMovements(1000)]);

  // ملخّص لكل تاجر: عدد الحركات، صافي الوحدات، آخر حركة
  const summary = new Map();
  for (const movement of movements) {
    if (!movement.customerId) continue;
    const entry = summary.get(movement.customerId) || { count: 0, net: 0, last: null };
    entry.count += 1;
    entry.net += movement.quantity;
    if (!entry.last || movement.createdAt > entry.last) entry.last = movement.createdAt;
    summary.set(movement.customerId, entry);
  }

  const listHost = h('div', { class: 'stack', style: { gap: '8px' } });

  function draw(term = '') {
    const q = term.trim().toLowerCase();
    const rows = customers
      .filter((customer) => !q
        || customer.name.toLowerCase().includes(q)
        || String(customer.phone || '').includes(q))
      .sort((a, b) => {
        const aLast = summary.get(a.id)?.last || '';
        const bLast = summary.get(b.id)?.last || '';
        return bLast.localeCompare(aLast) || a.name.localeCompare(b.name, 'ar');
      });

    if (rows.length === 0) {
      renderInto(listHost, emptyState({
        iconName: 'customers',
        title: customers.length === 0 ? 'لا عملاء بعد' : 'لا نتائج مطابقة',
        text: customers.length === 0 ? 'أضف أول تاجر ليبدأ كشف حسابه.' : 'جرّب بحثاً آخر.',
      }));
      return;
    }

    renderInto(listHost, ...rows.map((customer) => {
      const info = summary.get(customer.id);
      const lastKey = info?.last ? dayKey(new Date(info.last)) : null;
      const net = info?.net || 0;
      return h('button', {
        class: 'pcard',
        attrs: { type: 'button' },
        on: { click: () => navigate(`/statement/${customer.id}`) },
      },
        h('div', null,
          h('div', { class: 'pcard__name' }, h('span', { class: 'avatar avatar--sm', text: initials(customer.name) }), ' ', customer.name),
          h('div', { class: 'pcard__sku' }, ltr(customer.phone || '—')),
          h('div', { class: 'pcard__meta' },
            lastKey
              ? badge(`آخر حركة ${relativeDayLabel(lastKey)}`, 'gray')
              : badge('لا حركات', 'gray'),
            h('span', { class: 'pcard__qty', text: `${info?.count || 0} حركة` })
          )
        ),
        h('div', { class: 'pcard__acts' },
          h('span', { class: 'pcard__qty' }, ltr(String(net)), h('span', { class: 'pcard__sku', text: ' وحدة' })),
          icon('chevronLeft')
        )
      );
    }));
  }

  const search = searchField({
    placeholder: 'بحث بالاسم أو الهاتف',
    label: 'بحث عن تاجر',
    onInput: debounce((value) => draw(value), 150),
  });

  function openAddCustomer() {
    const nameInput = h('input', { class: 'input', type: 'text', placeholder: 'اسم التاجر', attrs: { 'aria-label': 'اسم التاجر' } });
    const phoneInput = h('input', { class: 'input', type: 'tel', placeholder: 'الهاتف', attrs: { 'aria-label': 'هاتف التاجر', inputmode: 'tel' } });

    const modal = openModal({
      title: 'تاجر جديد',
      body: [
        h('div', { class: 'field' }, h('label', { class: 'field__label', text: 'الاسم' }), nameInput),
        h('div', { class: 'field' }, h('label', { class: 'field__label', text: 'الهاتف (اختياري)' }), phoneInput),
        h('p', { class: 'field__hint', text: 'يُحفظ التاجر مرة واحدة، وكل حركة صرف أو مرتجع تُربط به من أول يوم.' }),
      ],
      footer: [
        h('button', {
          class: 'btn btn--primary',
          attrs: { type: 'button' },
          on: {
            click: async () => {
              const name = nameInput.value.trim();
              if (!name) { toastError('اكتب اسم التاجر'); return; }
              try {
                await createCustomer({ name, phone: phoneInput.value.trim(), notes: '' });
                notifyDataChanged();
                modal.close();
                toastOk('أُضيف التاجر');
                refresh();
              } catch (error) {
                toastError(error.message);
              }
            },
          },
        }, h('span', { text: 'حفظ' })),
        h('button', { class: 'btn btn--ghost', attrs: { type: 'button' }, text: 'إلغاء', on: { click: () => modal.close() } }),
      ],
    });
  }

  draw();

  return h('div', { class: 'stack' },
    h('div', { class: 'page__head' },
      h('span'),
      h('div', { class: 'page__actions' },
        h('button', { class: 'btn btn--primary', attrs: { type: 'button' }, on: { click: openAddCustomer } },
          h('span', { text: 'تاجر جديد' }), icon('plus'))
      )
    ),
    h('div', { class: 'field' }, search.element),
    listHost
  );
}
