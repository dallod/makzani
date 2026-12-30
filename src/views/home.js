/** الرئيسية — ثلاث صفحات الحركة على بعد ضغطة واحدة + ملخص المخزن. */

import { h, ltr } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { card, kpi, kpiGrid, badge, emptyState } from '../components/ui.js';
import { listProducts, stockStatus, STOCK_STATUS } from '../repositories/products.js';
import { listMovements, MOVEMENT } from '../repositories/inventory.js';
import { settings } from '../repositories/settings.js';
import { formatAmount, formatInt } from '../utils/format.js';
import { formatDate } from '../utils/dates.js';
import { formatBase } from '../utils/units.js';
import { createBackup, BACKUP_KIND } from '../services/backup.js';
import { toastOk, toastError } from '../components/feedback.js';

const TYPE_LABEL = {
  [MOVEMENT.IN]: 'استلام',
  [MOVEMENT.OUT]: 'صرف',
  [MOVEMENT.RETURN]: 'مرتجع',
  [MOVEMENT.COUNT]: 'جرد',
  [MOVEMENT.DAMAGE]: 'تلف',
  [MOVEMENT.INITIAL]: 'رصيد افتتاحي',
};

const TYPE_TONE = {
  [MOVEMENT.IN]: 'green',
  [MOVEMENT.OUT]: 'blue',
  [MOVEMENT.RETURN]: 'amber',
};

const ACTIONS = [
  {
    path: '#/supply',
    label: 'استلام شحنة',
    hint: 'داخل من مصنع — أصناف موجودة أو أول مرة تدخل',
    icon: 'box',
    tone: 'green',
  },
  {
    path: '#/issue',
    label: 'صرف لتاجر',
    hint: 'خارج من المخزن — بكود مسجّل عندك',
    icon: 'package',
    tone: 'blue',
  },
  {
    path: '#/returns',
    label: 'مرتجع من تاجر',
    hint: 'راجع من تاجر إلى المخزن',
    icon: 'refresh',
    tone: 'amber',
  },
];

export async function render() {
  const symbol = settings().currencySymbol;
  const [products, movements] = await Promise.all([listProducts(), listMovements(400)]);

  const active = products.filter((product) => product.isActive !== false);
  const stockValueMinor = active.reduce((sum, product) => sum + (product.costMinor || 0) * (product.quantity || 0), 0);
  const low = active.filter((product) => stockStatus(product) === STOCK_STATUS.LOW).length;
  const out = active.filter((product) => stockStatus(product) === STOCK_STATUS.OUT).length;

  const recent = movements
    .filter((movement) => [MOVEMENT.IN, MOVEMENT.OUT, MOVEMENT.RETURN].includes(movement.type))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 6);

  return h('div', { class: 'stack' },
    h('div', { class: 'page__head' },
      h('div', null,
        h('h2', { class: 'page__title', text: 'المخزن' }),
        h('p', { class: 'field__hint', text: 'استلام من المصنع، صرف للتاجر، ومرتجع — كل واحدة صفحة لوحدها.' })),
      h('button', {
        class: 'btn btn--ghost',
        attrs: { type: 'button', 'aria-label': 'صدّر نسخة احتياطية' },
        on: {
          click: async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            try {
              const result = await createBackup({ kind: BACKUP_KIND.MANUAL, download: true });
              toastOk(`تم تنزيل النسخة: ${result.fileName}`);
            } catch (error) {
              toastError(`تعذّر إنشاء النسخة: ${error.message}`);
            } finally {
              button.disabled = false;
            }
          },
        },
      }, icon('download'), h('span', { text: 'صدّر نسخة' }))
    ),

    /* الثلاث حركات */
    h('div', { class: 'home-actions' },
      ...ACTIONS.map((action) => h('a', {
        class: ['home-action', `home-action--${action.tone}`],
        attrs: { href: action.path },
      },
        h('span', { class: 'home-action__icon' }, icon(action.icon, { size: 26 })),
        h('span', { class: 'home-action__body' },
          h('span', { class: 'home-action__label', text: action.label }),
          h('span', { class: 'home-action__hint', text: action.hint })),
        icon('chevronLeft', { class: 'icon-chev' })
      ))
    ),

    kpiGrid(
      kpi({ label: 'الأصناف', value: formatInt(active.length), unit: 'صنف', iconName: 'products', tone: 'teal' }),
      kpi({ label: 'قيمة المخزون', value: formatAmount(stockValueMinor), unit: symbol, iconName: 'banknote', tone: 'blue' }),
      kpi({ label: 'مخزون منخفض', value: formatInt(low), unit: 'صنف', iconName: 'boxOpen', tone: 'amber' }),
      kpi({ label: 'غير متوفر', value: formatInt(out), unit: 'صنف', iconName: 'packageX', tone: 'red' })
    ),

    card({
      title: 'آخر الحركات',
      body: recent.length === 0
        ? emptyState({ iconName: 'history', title: 'لا حركات بعد', text: 'ابدأ باستلام شحنة من مصنع.' })
        : h('div', { class: 'stack', style: { gap: '6px' } },
            ...recent.map((movement) => h('div', { class: 'pcard' },
              h('div', null,
                h('div', { class: 'pcard__name' }, h('span', { text: movement.productName }),
                  h('span', { class: 'line__code', text: movement.codeAtMovement || movement.code || '' })),
                h('div', { class: 'pcard__sku', text: `${formatDate(movement.createdAt, 'DD/MM/YYYY')} · ${movement.partyName || movement.customerName || movement.supplierName || ''}` })
              ),
              h('div', { style: { display: 'flex', 'flex-direction': 'column', 'align-items': 'flex-end', gap: '4px' } },
                badge(TYPE_LABEL[movement.type] || movement.type, TYPE_TONE[movement.type] || 'gray'),
                h('span', { class: 'pcard__qty', text: `${movement.quantity > 0 ? '+' : ''}${movement.quantity}` }))
            )))
    })
  );
}
