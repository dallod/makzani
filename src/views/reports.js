/** تقارير المخزن — حركة الأصناف، قيمة المخزون، أصناف راكدة، وتنبيهات. */

import { h, render as renderInto, ltr } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { card, kpi, kpiGrid, badge, emptyState } from '../components/ui.js';
import { maskedDateField } from '../components/date-field.js';
import { settings } from '../repositories/settings.js';
import { listCustomers } from '../repositories/customers.js';
import { listSuppliers } from '../repositories/suppliers.js';
import { listProducts } from '../repositories/products.js';
import { MOVEMENT_LABEL } from '../repositories/inventory.js';
import { movementsReport, stockValueReport, idleProductsReport, stockAlertsReport } from '../services/reports.js';
import { exportRows, exportFileName } from '../services/excel.js';
import { formatAmount, formatInt } from '../utils/format.js';
import { formatDate, dayKey, addDays } from '../utils/dates.js';
import { formatBase } from '../utils/units.js';
import { toastOk, toastError } from '../components/feedback.js';

const TABS = [
  { id: 'movements', label: 'حركة الأصناف' },
  { id: 'value', label: 'قيمة المخزون' },
  { id: 'idle', label: 'أصناف راكدة' },
  { id: 'alerts', label: 'تنبيهات المخزون' },
];

const TYPE_TONE = { in: 'green', out: 'blue', return: 'amber', count: 'gray', damage: 'red' };

export async function render() {
  const symbol = settings().currencySymbol;
  const [products, customers, suppliers] = await Promise.all([listProducts(), listCustomers(), listSuppliers()]);
  const partyById = new Map([...customers, ...suppliers].map((party) => [party.id, party]));
  const productById = new Map(products.map((product) => [product.id, product]));

  const state = {
    tab: 'movements',
    from: dayKey(addDays(new Date(), -30)),
    to: dayKey(new Date()),
    type: 'all',
    partyId: '',
    days: 30,
  };

  const bodyHost = h('div', { class: 'stack', style: { gap: '8px' } });
  const tabsHost = h('div', { class: 'catbar', attrs: { role: 'tablist' } });

  function drawTabs() {
    renderInto(tabsHost, ...TABS.map((tab) => h('button', {
      class: 'catbar__chip',
      attrs: { type: 'button', role: 'tab', 'aria-selected': String(state.tab === tab.id) },
      on: { click: () => { state.tab = tab.id; drawTabs(); draw(); } },
    }, h('span', { text: tab.label }))));
  }

  async function draw() {
    if (state.tab === 'movements') return drawMovements();
    if (state.tab === 'value') return drawValue();
    if (state.tab === 'idle') return drawIdle();
    return drawAlerts();
  }

  function row(title, sub, right) {
    return h('div', { class: 'pcard' },
      h('div', null,
        h('div', { class: 'pcard__name' }, h('span', { text: title })),
        h('div', { class: 'pcard__sku', text: sub })),
      h('div', { style: { display: 'flex', 'flex-direction': 'column', 'align-items': 'flex-end', gap: '4px' } }, right));
  }

  async function drawMovements() {
    const report = await movementsReport({ fromKey: state.from, toKey: state.to, type: state.type, partyId: state.partyId });

    const filters = h('div', { class: 'stack', style: { gap: '8px' } },
      h('div', { class: 'form-grid' },
        maskedDateField({ label: 'من', value: state.from, onChange: (v) => { state.from = v; draw(); } }),
        maskedDateField({ label: 'إلى', value: state.to, onChange: (v) => { state.to = v; draw(); } })),
      h('div', { class: 'catbar', attrs: { role: 'group', 'aria-label': 'نوع الحركة' } },
        h('button', {
          class: 'catbar__chip',
          attrs: { type: 'button', 'aria-pressed': String(state.type === 'all') },
          on: { click: () => { state.type = 'all'; draw(); } },
        }, h('span', { text: 'الكل' })),
        ['in', 'out', 'return', 'count', 'damage'].map((type) => h('button', {
          class: 'catbar__chip',
          attrs: { type: 'button', 'aria-pressed': String(state.type === type) },
          on: { click: () => { state.type = type; draw(); } },
        }, h('span', { text: MOVEMENT_LABEL[type] || type })))),
      h('div', { class: 'field' },
        h('label', { class: 'field__label', text: 'الجهة' }),
        h('select', {
          class: 'input',
          on: { change: (event) => { state.partyId = event.target.value; draw(); } },
        },
          h('option', { attrs: { value: '' }, text: 'كل الجهات' }),
          ...[...customers, ...suppliers].map((party) => h('option', {
            attrs: { value: party.id, selected: state.partyId === party.id },
            text: party.name,
          })))));

    const list = report.movements.length === 0
      ? emptyState({ iconName: 'history', title: 'لا حركات في الفترة', text: 'غيّر التاريخ أو النوع.' })
      : h('div', { class: 'stack', style: { gap: '6px' } },
          ...report.movements.slice(0, 100).map((movement) => row(
            movement.productName,
            `${formatDate(movement.createdAt, 'DD/MM/YYYY')} · ${partyById.get(movement.partyId)?.name || movement.partyName || ''} · ${movement.codeAtMovement || ''}`,
            [
              badge(MOVEMENT_LABEL[movement.type] || movement.type, TYPE_TONE[movement.type] || 'gray'),
              h('span', { class: 'pcard__qty', text: `${movement.quantity > 0 ? '+' : ''}${movement.quantity}` }),
            ]
          )));

    renderInto(bodyHost,
      card({ body: filters }),
      kpiGrid(
        kpi({ label: 'استلام', value: formatInt(report.totals.inUnits), unit: 'وحدة', iconName: 'box', tone: 'teal' }),
        kpi({ label: 'صرف', value: formatInt(report.totals.outUnits), unit: 'وحدة', iconName: 'package', tone: 'blue' }),
        kpi({ label: 'مرتجع', value: formatInt(report.totals.returnUnits), unit: 'وحدة', iconName: 'refresh', tone: 'amber' }),
        kpi({ label: 'قيمة الحركة', value: formatAmount(report.totals.valueMinor), unit: symbol, iconName: 'banknote', tone: 'violet' })
      ),
      card({ title: `الحركات (${report.movements.length})`, body: list })
    );
  }

  async function drawValue() {
    const report = await stockValueReport();
    renderInto(bodyHost,
      kpiGrid(
        kpi({ label: 'قيمة المخزون', value: formatAmount(report.totalMinor), unit: symbol, iconName: 'banknote', tone: 'teal' }),
        kpi({ label: 'الأصناف', value: formatInt(report.count), unit: 'صنف', iconName: 'products', tone: 'blue' }),
        kpi({ label: 'الوحدات', value: formatInt(report.totalUnits), unit: 'وحدة', iconName: 'box', tone: 'violet' })
      ),
      card({
        title: 'قيمة كل صنف',
        body: h('div', { class: 'stack', style: { gap: '6px' } },
          ...report.rows.map((row2) => row(
            row2.product.name,
            `${row2.product.code || ''} · ${formatBase(row2.quantity, row2.product)} × ${formatAmount(row2.unitPriceMinor)} ${symbol}`,
            h('span', { class: 'pcard__qty' }, ltr(formatAmount(row2.valueMinor)), ` ${symbol}`)
          ))),
      })
    );
  }

  async function drawIdle() {
    const report = await idleProductsReport({ days: state.days });
    const picker = h('div', { class: 'catbar', attrs: { role: 'group', 'aria-label': 'المدة' } },
      [7, 30, 60, 90].map((days) => h('button', {
        class: 'catbar__chip',
        attrs: { type: 'button', 'aria-pressed': String(state.days === days) },
        on: { click: () => { state.days = days; draw(); } },
      }, h('span', { text: `${days} يوم` }))));

    renderInto(bodyHost,
      card({ body: picker }),
      card({
        title: `أصناف مفيش عليها حركة من ${report.days} يوم (${report.rows.length})`,
        body: report.rows.length === 0
          ? emptyState({ iconName: 'checkCircle', title: 'كل الأصناف بتتحرك', text: 'مفيش صنف راكد في المدة دي.' })
          : h('div', { class: 'stack', style: { gap: '6px' } },
              ...report.rows.map((row2) => row(
                row2.product.name,
                row2.lastKey ? `آخر حركة ${row2.lastKey}` : 'مفيش حركة مسجّلة',
                h('span', { class: 'pcard__qty', text: formatBase(row2.product.quantity || 0, row2.product) })
              ))),
      })
    );
  }

  async function drawAlerts() {
    const report = await stockAlertsReport();
    renderInto(bodyHost,
      kpiGrid(
        kpi({ label: 'مخزون منخفض', value: formatInt(report.low.length), unit: 'صنف', iconName: 'boxOpen', tone: 'amber' }),
        kpi({ label: 'غير متوفر', value: formatInt(report.out.length), unit: 'صنف', iconName: 'packageX', tone: 'red' })
      ),
      card({
        title: 'غير متوفر',
        body: report.out.length === 0
          ? emptyState({ iconName: 'checkCircle', title: 'مفيش صنف ناقص', text: 'كل الأصناف متوفرة.' })
          : h('div', { class: 'stack', style: { gap: '6px' } },
              ...report.out.map((product) => row(product.name, product.code || '', h('span', { class: 'pcard__qty', text: '0' })))),
      }),
      card({
        title: 'مخزون منخفض',
        body: report.low.length === 0
          ? emptyState({ iconName: 'checkCircle', title: 'مفيش أصناف منخفضة', text: 'كل الأصناف فوق حد التنبيه.' })
          : h('div', { class: 'stack', style: { gap: '6px' } },
              ...report.low.map((product) => row(
                product.name,
                `${product.code || ''} · حد التنبيه ${product.lowStockThreshold}`,
                h('span', { class: 'pcard__qty', text: formatBase(product.quantity, product) })
              ))),
      })
    );
  }

  drawTabs();
  await draw();

  return h('div', { class: 'stack' },
    h('div', { class: 'page__head' },
      h('div', null, h('h2', { class: 'page__title', text: 'التقارير' })),
      h('div', { class: 'page__actions' },
        h('button', {
          class: 'btn btn--ghost',
          attrs: { type: 'button' },
          on: {
            click: async () => {
              try {
                const report = await stockValueReport();
                await exportRows([
                  ['الكود', 'الصنف', 'الكمية', 'سعر الصنف', 'القيمة'],
                  ...report.rows.map((row2) => [
                    row2.product.code || '', row2.product.name, row2.quantity,
                    row2.unitPriceMinor / 100, row2.valueMinor / 100,
                  ]),
                ], { fileName: exportFileName('قيمة-المخزون'), sheetName: 'قيمة المخزون', columnWidths: [16, 30, 12, 14, 16] });
                toastOk('تم تصدير قيمة المخزون');
              } catch (error) {
                toastError(error.message);
              }
            },
          },
        }, icon('download'), h('span', { text: 'تصدير Excel' })))),
    tabsHost,
    bodyHost
  );
}
