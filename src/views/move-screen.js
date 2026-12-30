/**
 * شاشة حركة مخزون جماعية — تُبنى منها ثلاث صفحات مستقلة:
 * استلام شحنة (داخل من مصنع)، صرف لتاجر (خارج)، مرتجع من تاجر (داخل).
 *
 * كل الثلاثة نفس التخطيط ونفس القواعد؛ الفرق في اتجاه الحركة ونوعها ولون الشريط
 * وجهة التعامل (عميل/مورد). أي تغيير في السلوك يُكتب هنا مرة واحدة.
 */

import { h, render as renderInto, ltr, debounce } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { badge, emptyState, searchField, field } from '../components/ui.js';
import { openModal, toastOk, toastError } from '../components/feedback.js';
import { listProducts, listCategories, stockStatus, STOCK_LABEL, STOCK_TONE, createProduct } from '../repositories/products.js';
import { listMovements, applyMovement, MOVEMENT } from '../repositories/inventory.js';
import { tx, put } from '../db/db.js';
import { STORES } from '../db/schema.js';
import { uid } from '../utils/id.js';
import { formatInt, initials, formatAmount } from '../utils/format.js';
import { BOX, PIECE, hasBox, formatBase, boxHint, conversionText, unitWord } from '../utils/units.js';
import { settings } from '../repositories/settings.js';
import { formatDate, dayKey } from '../utils/dates.js';
import { maskedDateField } from '../components/date-field.js';
import { validateProduct } from '../validation/validators.js';
import { notifyDataChanged } from '../state/store.js';
import { refresh } from '../router.js';

/**
 * @param {object} config
 * @param {'customer'|'supplier'} config.partyKind
 * @param {() => Promise<object[]>} config.loadParties
 * @param {-1|1} config.direction
 * @param {string} config.movementType
 * @param {string} config.reason
 * @param {string} config.refType
 * @param {string} config.actionLabel
 * @param {string} config.partyLabel
 * @param {'primary'|'green'|'amber'} config.tone
 * @param {string} config.recentLabel
 * @param {boolean} [config.capByParty] المرتجع لا يتجاوز ما صُرف فعلاً لهذه الجهة
 * @param {boolean} [config.linkCustomer] يُربط العميل بالحركة (لازم لكشف الحساب)
 * @param {boolean} [config.withShipment] هيدر استلام شحنة: تاريخ + رقم إذن، وكل الحركات بتتجمع بـshipmentRef
 */
export function createMoveScreen(config) {
  return async function render() {
    const [products, categories, parties, movements] = await Promise.all([
      listProducts(), listCategories(), config.loadParties(), listMovements(1000),
    ]);

    const active = products.filter((product) => product.isActive !== false);
    const symbol = settings().currencySymbol;
    /** قيمة السطر = القطع × سعر الصنف الحالي (بالقروش) */
    /** اسم واحد للوحدة في الشريط: وحدة الصنف لو سطر واحد، وإلا الاسم العام */
const barUnitWord = (rows, count) => {
  const units = new Set(rows.map((r) => r.product.unit || 'قطعة'));
  return units.size === 1 ? unitWord(count, [...units][0]) : unitWord(count, 'قطعة');
};

const lineValue = (product, qtyBase) => (product.costMinor || 0) * qtyBase;
    const categoryById = new Map(categories.map((category) => [category.id, category]));

    let party = null;
    let query = '';
    let categoryFilter = 'all';
    let entryUnit = PIECE;
    /** @type {Map<string, {qtyBase:number, unit:string}>} */
    const lines = new Map();

    /** الصافي الذي استلمه العميل فعلاً لكل صنف (صرف − مرتجع) */
    function receivedByParty(partyId) {
      const map = new Map();
      if (!partyId) return map;
      for (const movement of movements) {
        if (movement.customerId !== partyId) continue;
        if (movement.type === MOVEMENT.OUT) map.set(movement.productId, (map.get(movement.productId) || 0) + Math.abs(movement.quantity));
        else if (movement.type === MOVEMENT.RETURN) map.set(movement.productId, (map.get(movement.productId) || 0) - movement.quantity);
      }
      return map;
    }

    let received = new Map();

    const partyHost = h('div');
    const shipmentHost = h('div');
    /** هيدر الشحنة: تاريخ الاستلام (افتراضي النهارده) + رقم الإذن الاختياري */
    const shipment = { date: dayKey(new Date()), permit: '' };
    const chipsHost = h('div');
    const unitToggleHost = h('div');
    const gridHost = h('div', { class: 'product-grid' });
    const linesHost = h('div', { class: 'stack', style: { gap: '8px' } });
    const recentHost = h('div', { class: 'stack', style: { gap: '6px' } });
    const bar = h('div', { class: ['cart-bar', config.tone !== 'primary' && `cart-bar--${config.tone}`], hidden: true });

    /* ----------------------------- هيدر الشحنة ----------------------------- */

    function drawShipment() {
      if (!config.withShipment) return;
      const permitInput = h('input', {
        class: 'input', type: 'text', value: shipment.permit,
        placeholder: 'اختياري — رقم إذن الاستلام',
        attrs: { 'aria-label': 'رقم الإذن' },
      });
      permitInput.addEventListener('input', () => { shipment.permit = permitInput.value; });

      renderInto(shipmentHost, h('div', { class: 'card shipment' },
        h('div', { class: 'row-between', style: { display: 'flex', 'align-items': 'center', 'justify-content': 'space-between', gap: '8px' } },
          h('div', { class: 'section-title', text: 'استلام شحنة' }),
          h('button', {
            class: 'btn btn--ghost btn--sm',
            attrs: { type: 'button', 'aria-label': 'إضافة صنف جديد' },
            on: { click: openQuickAdd },
          }, h('span', { text: '＋ صنف جديد' }))),
        h('div', { class: 'form-grid' },
          maskedDateField({
            label: 'تاريخ الاستلام',
            value: shipment.date,
            hint: 'افتراضي النهارده — عدّله لو الشحنة وصلت يوم تاني.',
            onChange: (value) => { shipment.date = value; },
          }),
          h('div', { class: 'field' },
            h('label', { class: 'field__label', text: 'رقم الإذن' }),
            permitInput)
        ),
        h('p', { class: 'field__hint', text: 'كل الأصناف اللي هتتورّد دلوقتي بتتسجل كشحنة واحدة بنفس الرقم.' })
      ));
    }

    /** شيت "صنف جديد" — يضيف الصنف ويسجّله كسطر في نفس الشحنة من غير مغادرة الشاشة */
    function openQuickAdd() {
      const codeField = field({ label: 'الكود', name: 'qa-code', required: true, placeholder: 'مثال: شاي250', maxLength: 40 });
      const nameField = field({ label: 'اسم الصنف', name: 'qa-name', required: true, placeholder: 'مثال: شاي ناعم 250 جم', maxLength: 120 });
      const categoryField = field({
        label: 'التصنيف', name: 'qa-category', required: true,
        value: categoryFilter !== 'all' ? categoryFilter : '',
        options: [{ value: '', label: 'اختر التصنيف' }, ...categories.map((c) => ({ value: c.id, label: c.name }))],
      });
      const boxField = field({
        label: 'عدد القطع في الصندوق', name: 'qa-box',
        placeholder: 'اتركه فاضي لو مفيش صندوق', hint: 'اختياري — بيخليك تدخل بالصندوق في نفس الشاشة.',
      });
      const priceField = field({ label: 'سعر الصنف', name: 'qa-price', required: true, placeholder: '0', suffix: symbol });

      const error = h('p', { class: 'field__hint', style: { color: 'var(--red, #B42318)' } });

      const modal = openModal({
        title: 'صنف جديد',
        body: h('div', { class: 'stack', style: { gap: '10px' } },
          codeField.element, nameField.element, categoryField.element, boxField.element, priceField.element, error),
        footer: [
          h('button', { class: 'btn btn--ghost', attrs: { type: 'button' }, on: { click: () => modal.close() } }, h('span', { text: 'إلغاء' })),
          h('button', { class: 'btn btn--primary', attrs: { type: 'button' }, on: { click: save } }, h('span', { text: 'حفظ وإضافة' })),
        ],
      });

      async function save() {
        error.textContent = '';
        const perBox = boxField.value.trim() === '' ? null : Number(boxField.value);
        const result = validateProduct({
          name: nameField.value,
          code: codeField.value,
          categoryId: categoryField.value,
          unit: 'قطعة',
          cost: priceField.value,
          price: priceField.value,
          taxRateBp: settings().taxRateBp,
          quantity: 0,
          lowStockThreshold: 0,
        });
        if (!result.ok) {
          if (result.errors.code) codeField.setError(result.errors.code);
          if (result.errors.name) nameField.setError(result.errors.name);
          if (result.errors.categoryId) categoryField.setError(result.errors.categoryId);
          if (result.errors.cost) priceField.setError(result.errors.cost);
          return;
        }
        if (perBox != null && (!Number.isInteger(perBox) || perBox < 2)) {
          boxField.setError('عدد القطع في الصندوق لازم يكون 2 أو أكتر');
          return;
        }

        try {
          const created = await createProduct({ ...result.value, unitsPerBox: perBox });
          active.unshift(created);
          categories.splice(0, categories.length, ...categories);
          modal.close();
          addLine(created, 1);
          drawGrid();
          toastOk(`اتضاف "${created.name}" كسطر في الشحنة`);
        } catch (err) {
          codeField.setError(err.message || 'تعذّر حفظ الصنف');
        }
      }
    }

    /* ------------------------------- الجهة ------------------------------- */

    function drawParty() {
      renderInto(partyHost, h('button', {
        class: ['issue__cust', party && 'issue__cust--set'],
        attrs: { type: 'button' },
        on: { click: openPartyPicker },
      },
        h('span', { class: 'avatar avatar--sm', text: party ? initials(party.name) : '؟' }),
        h('div', null,
          h('div', { class: 'issue__cust-label', text: config.partyLabel }),
          h('div', { class: 'issue__cust-name', text: party ? party.name : `اختر ${config.partyKind === 'supplier' ? 'المصنع' : 'التاجر'}` })
        ),
        icon('chevronDown', { class: 'icon-chev' })
      ));
    }

    function openPartyPicker() {
      const listHost = h('div', { class: 'stack', style: { gap: '6px' } });
      const search = searchField({
        placeholder: 'بحث بالاسم أو الهاتف',
        label: 'بحث',
        onInput: debounce((value) => draw(value), 150),
      });

      function draw(term = '') {
        const q = term.trim().toLowerCase();
        const rows = parties.filter((item) => !q
          || item.name.toLowerCase().includes(q)
          || String(item.phone || '').includes(q));

        if (rows.length === 0) {
          renderInto(listHost, emptyState({
            iconName: 'customers',
            title: 'لا نتائج',
            text: config.partyKind === 'supplier' ? 'أضف مورداً أولاً.' : 'أضف عميلاً من شاشة العملاء أولاً.',
          }));
          return;
        }

        const items = rows.map((item) => h('button', {
          class: 'issue__cust',
          attrs: { type: 'button' },
          on: {
            click: () => {
              party = item;
              received = receivedByParty(item.id);
              modal.close();
              drawParty();
    drawShipment();
              drawGrid();
              drawBar();
            },
          },
        },
          h('span', { class: 'avatar avatar--sm', text: initials(item.name) }),
          h('div', null,
            h('div', { class: 'issue__cust-name', text: item.name }),
            h('div', { class: 'issue__cust-label' }, ltr(item.phone || ''))
          )
        ));

        renderInto(listHost, h('div', { class: 'stack', style: { gap: '6px' } }, ...items));
      }

      const modal = openModal({ title: `اختيار ${config.partyKind === 'supplier' ? 'المورد' : 'العميل'}`, size: 'lg', body: [search.element, listHost] });
      draw();
    }

    /* ------------------------------ الأصناف ------------------------------ */

    function maxFor(product) {
      // استلام/مرتجع (داخل): مفيش سقف — بتضيف اللي وصل مهما كان المخزون
      if (config.direction > 0) return Infinity;
      if (!config.capByParty) return product.quantity;
      return Math.min(product.quantity, received.get(product.id) || 0);
    }

    function visible() {
      const term = query.trim().toLowerCase();
      return active.filter((product) => {
        if (categoryFilter !== 'all' && product.categoryId !== categoryFilter) return false;
        if (!term) return true;
        return `${product.code || product.sku || ''} ${product.nameLower || product.name.toLowerCase()}`.toLowerCase().includes(term);
      });
    }

    /** خطوة الإضافة بوحدة الإدخال الحالية (صندوق أو قطعة) */
    function stepFor(product) {
      return entryUnit === BOX && hasBox(product) ? product.unitsPerBox : 1;
    }

    function addLine(product, dir = 1) {
      const step = stepFor(product);
      const current = lines.get(product.id);
      const nextBase = (current?.qtyBase || 0) + dir * step;

      if (nextBase <= 0) lines.delete(product.id);
      else if (nextBase > maxFor(product)) {
        toastError(config.capByParty
          ? `المتاح للإرجاع من «${product.name}» هو ${formatBase(maxFor(product), product)}`
          : `المتاح من «${product.name}» هو ${formatBase(product.quantity, product)}`);
        return;
      } else {
        lines.set(product.id, { qtyBase: nextBase, unit: entryUnit === BOX && hasBox(product) ? BOX : PIECE });
      }

      drawLines();
      drawBar();
    }

    function drawGrid() {
      const rows = visible();
      if (rows.length === 0) {
        // صرف: الكود لازم يكون مسجّل عندك — مفيش صرف بكود مش موجود
        if (config.direction < 0 && query.trim()) {
          renderInto(gridHost, emptyState({
            iconName: 'search',
            title: `الكود «${query.trim()}» غير مسجل`,
            text: 'مفيش صرف بكود مش مسجل في المخزن. سجّل الصنف الأول من صفحة الأصناف أو من استلام شحنة.',
          }));
          return;
        }
        if (config.withShipment) {
          renderInto(gridHost, emptyState({
            iconName: 'search',
            title: 'لا أصناف مطابقة',
            text: 'لو الصنف أول مرة يدخل المخزن، اضغط "＋ صنف جديد" فوق وسجّله بكوده.',
          }));
          return;
        }
        renderInto(gridHost, emptyState({ iconName: 'search', title: 'لا أصناف مطابقة', text: 'جرّب بحثاً آخر.' }));
        return;
      }

      renderInto(gridHost, ...rows.map((product) => {
        const chosen = lines.get(product.id) || 0;
        const status = stockStatus(product);
        const max = maxFor(product);
        const disabled = config.direction < 0 && max <= 0;
        return h('button', {
          class: 'product-card',
          attrs: { type: 'button', disabled },
          on: { click: () => addLine(product) },
        },
          h('span', { class: 'product-card__badge' },
            badge(chosen > 0 ? `×${chosen}` : (disabled ? 'غير متاح' : STOCK_LABEL[status]), chosen > 0 ? 'blue' : (disabled ? 'gray' : STOCK_TONE[status]))),
          h('div', { class: 'product-card__img product-card__img--ph' }, icon('package')),
          h('div', { class: 'product-card__name', text: product.name }),
          h('div', { class: 'product-card__code', text: product.code || product.sku || '' }),
          h('div', { class: 'product-card__stock', text: config.direction > 0
            ? `في المخزن ${formatBase(product.quantity, product)}`
            : (config.capByParty ? `صُرف له ${formatBase(max, product)}` : `المتاح ${formatBase(product.quantity, product)}`) }),
          hasBox(product) ? h('div', { class: 'product-card__sku', text: `${product.unitsPerBox} ${product.unit || 'قطعة'} في الصندوق` }) : null
        );
      }));
    }

    function drawUnitToggle() {
      renderInto(unitToggleHost, h('div', { class: 'catbar', attrs: { role: 'group', 'aria-label': 'وحدة الإدخال' } },
        h('span', { class: 'unit-label', text: 'أدخل بـ:' }),
        [PIECE, BOX].map((unit) => h('button', {
          class: 'catbar__chip',
          attrs: { type: 'button', 'aria-pressed': String(entryUnit === unit) },
          on: { click: () => { entryUnit = unit; drawUnitToggle(); } },
        }, h('span', { text: unit === BOX ? 'صندوق' : 'قطعة' })))
      ));
    }

    function drawChips() {
      renderInto(chipsHost, h('div', { class: 'catbar', attrs: { role: 'group', 'aria-label': 'التصنيفات' } },
        h('button', {
          class: 'catbar__chip',
          attrs: { type: 'button', 'aria-pressed': String(categoryFilter === 'all') },
          on: { click: () => { categoryFilter = 'all'; drawChips(); drawGrid(); } },
        }, h('span', { text: 'الكل' })),
        ...categories.map((category) => h('button', {
          class: 'catbar__chip',
          attrs: { type: 'button', 'aria-pressed': String(categoryFilter === category.id) },
          on: { click: () => { categoryFilter = category.id; drawChips(); drawGrid(); } },
        }, h('span', { text: category.name })))
      ));
    }

    /* ------------------------------ السطور ------------------------------ */

    function selected() {
      return [...lines.entries()]
        .map(([productId, line]) => ({ product: active.find((item) => item.id === productId), ...line }))
        .filter((line) => line.product);
    }

    function drawLines() {
      const rows = selected();
      if (rows.length === 0) {
        renderInto(linesHost, h('p', { class: 'field__hint', text: 'لم تُضف أصنافاً بعد. اضغط على صنف لإضافته.' }));
        return;
      }
      renderInto(linesHost, ...rows.map(({ product, qtyBase, unit }) => {
        const entered = unit === BOX && hasBox(product) ? qtyBase / product.unitsPerBox : qtyBase;
        return h('div', { class: 'line' },
          h('div', null,
            h('div', { class: 'line__name' }, h('span', { text: product.name }),
              h('span', { class: 'line__code', text: product.code || product.sku || '' })),
            h('div', { class: 'line__sub', text: `${categoryById.get(product.categoryId)?.name || 'بدون تصنيف'} · المتاح ${formatBase(product.quantity, product)}` }),
            unit === BOX ? h('div', { class: 'line__conv', text: conversionText(entered, BOX, product) }) : null,
            h('div', { class: 'line__value' }, product.costMinor
              ? h('span', null, ltr(formatAmount(lineValue(product, qtyBase))), ` ${symbol}`)
              : h('span', { class: 'line__noprice', text: 'بدون سعر' }))
          ),
          h('div', { class: 'line__ctrl' },
            h('button', {
              class: 'stepbtn', attrs: { type: 'button', 'aria-label': `تقليل ${product.name}` },
              on: { click: () => addLine(product, -1) },
            }, icon('minus')),
            h('span', { class: 'line__qty', text: unit === BOX ? `${entered} ص` : String(entered) }),
            h('button', {
              class: 'stepbtn stepbtn--primary', attrs: { type: 'button', 'aria-label': `زيادة ${product.name}` },
              on: { click: () => addLine(product, 1) },
            }, icon('plus'))
          )
        );
      }));
    }

    function drawBar() {
      const rows = selected();
      const units = rows.reduce((sum, line) => sum + line.qtyBase, 0);
      const totalValue = rows.reduce((sum, line) => sum + lineValue(line.product, line.qtyBase), 0);
      bar.hidden = rows.length === 0;
      bar.replaceChildren(
        h('span', { class: 'cart-bar__icon' }, icon(config.direction < 0 ? 'package' : 'box')),
        h('div', { class: 'cart-bar__block' },
          h('span', { class: 'cart-bar__label', text: 'الأصناف' }),
          h('span', { class: 'cart-bar__value', text: `${rows.length} ${rows.length === 1 ? 'صنف' : 'أصناف'} · ${units} ${barUnitWord(rows, units)}` })
        ),
        h('div', { class: 'cart-bar__sep' }),
        h('div', { class: 'cart-bar__block' },
          h('span', { class: 'cart-bar__label', text: 'القيمة' }),
          h('span', { class: 'cart-bar__value' }, ltr(formatAmount(totalValue)), ` ${symbol}`)
        ),
        h('button', {
          class: 'btn btn--primary',
          attrs: { type: 'button' },
          on: { click: submit },
        }, h('span', { text: config.actionLabel }), icon('checkCircle'))
      );
    }

    async function submit() {
      const rows = selected();
      if (rows.length === 0) { toastError('أضف صنفاً واحداً على الأقل'); return; }
      if (!party) { toastError(`اختر ${config.partyKind === 'supplier' ? 'المصنع' : 'التاجر'} أولاً`); openPartyPicker(); return; }

      const refId = uid(config.refType);
      const note = `${config.actionLabel} ${config.direction < 0 ? 'إلى' : 'من'} ${party.name}`;
      const shipmentRef = config.withShipment ? refId : '';
      const totalValueMinor = rows.reduce((sum, line) => sum + lineValue(line.product, line.qtyBase), 0);

      try {
        await tx([STORES.products, STORES.inventoryMovements, STORES.shipments], 'readwrite', async (stores) => {
          for (const { product, qtyBase, unit } of rows) {
            const enteredQty = unit === BOX && hasBox(product) ? qtyBase / product.unitsPerBox : qtyBase;
            await applyMovement(stores, {
              productId: product.id,
              delta: config.direction * qtyBase,
              enteredQty,
              enteredUnit: unit,
              unitsPerBox: product.unitsPerBox ?? null,
              unitPriceAtMovement: product.costMinor || 0,
              type: config.movementType,
              reason: config.reason,
              note,
              refType: config.refType,
              refId,
              partyType: config.partyKind === 'supplier' ? 'factory' : 'trader',
              customerId: config.partyKind === 'customer' ? party.id : '',
              customerName: config.partyKind === 'customer' ? party.name : '',
              supplierId: config.partyKind === 'supplier' ? party.id : '',
              supplierName: config.partyKind === 'supplier' ? party.name : '',
              shipmentRef,
              shipmentDate: config.withShipment ? shipment.date : '',
              shipmentPermit: config.withShipment ? shipment.permit.trim() : '',
            });
          }

          if (config.withShipment) {
            await put(stores[STORES.shipments], {
              id: shipmentRef,
              ref: shipmentRef,
              supplierId: party.id,
              supplierName: party.name,
              date: shipment.date,
              permit: shipment.permit.trim(),
              note,
              lineCount: rows.length,
              units: rows.reduce((sum, line) => sum + line.qtyBase, 0),
              totalValueMinor,
              createdAt: new Date().toISOString(),
              dayKey: shipment.date,
            });
          }
        });

        notifyDataChanged();
        toastOk(`تم ${config.actionLabel} ${rows.length} ${rows.length === 1 ? 'صنف' : 'أصناف'} ${config.direction < 0 ? 'إلى' : 'من'} ${party.name}`);
        lines.clear();
        shipment.permit = '';
        shipment.date = dayKey(new Date());
        drawShipment();
        refresh();
      } catch (error) {
        toastError(error.message);
      }
    }

    /* ----------------------------- آخر العمليات ----------------------------- */

    function drawRecent() {
      const groups = new Map();
      for (const movement of movements) {
        if (movement.type !== config.movementType || movement.reason !== config.reason) continue;
        const key = movement.refId || movement.id;
        const entry = groups.get(key) || {
          note: movement.note, at: movement.createdAt, count: 0, units: 0,
          permit: movement.shipmentPermit || '', value: 0,
        };
        entry.value += movement.lineValueMinor || 0;
        entry.count += 1;
        entry.units += Math.abs(movement.quantity);
        groups.set(key, entry);
      }

      const rows = [...groups.values()].slice(0, 4);
      renderInto(recentHost, rows.length === 0
        ? h('p', { class: 'field__hint', text: 'لا عمليات مسجّلة بعد.' })
        : h('div', { class: 'stack', style: { gap: '6px' } },
            ...rows.map((row) => h('div', { class: 'pcard' },
              h('div', null,
                h('div', { class: 'pcard__name', text: row.note }),
                h('div', { class: 'pcard__sku', text: row.permit
                  ? `${formatDate(row.at, 'DD/MM/YYYY')} · إذن ${row.permit}`
                  : formatDate(row.at, 'DD/MM/YYYY') })
              ),
              h('div', { class: 'pcard__qty', text: `${row.count} ${row.count === 1 ? 'صنف' : 'أصناف'} · ${row.units} ${unitWord(row.units, 'قطعة')}` })
            ))
          ));
    }

    /* -------------------------------- التركيب -------------------------------- */

    const search = searchField({
      placeholder: 'بحث بالكود أو الاسم',
      label: 'بحث عن صنف',
      onInput: debounce((value) => { query = value; drawGrid(); }, 180),
    });

    drawParty();
    drawShipment();
    drawUnitToggle();
    drawChips();
    drawGrid();
    drawLines();
    drawBar();
    drawRecent();

    return h('div', { class: 'stack' },
      h('div', { class: 'page__head' },
        h('span'),
        h('div', { class: 'page__actions' },
          h('a', { class: 'btn btn--ghost', href: '#/inventory' }, h('span', { text: 'المخزون' }), icon('inventory'))
        )
      ),
      partyHost,
      config.withShipment ? shipmentHost : null,
      h('div', { class: 'field' }, search.element),
      unitToggleHost,
      chipsHost,
      gridHost,
      h('div', { class: 'section-title', text: 'الأصناف في هذه العملية' }),
      linesHost,
      h('div', { class: 'section-title', text: config.recentLabel }),
      recentHost,
      bar,
      h('div', { class: 'bar-spacer' })
    );
  };
}
