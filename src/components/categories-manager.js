/**
 * إدارة التصنيفات — إضافة/تعديل/حذف/نقل منتجات.
 * تُستخدم من شاشة الأصناف. أي تغيير يُعلم الواجهة لتُعاد القراءة.
 */

import { h } from '../utils/dom.js';
import { icon } from './icons.js';
import { openModal, promptDialog, confirmDialog, toastOk, toastError } from './feedback.js';
import {
  listProducts, listCategories, createCategory, updateCategory, deleteCategory, updateProduct,
} from '../repositories/products.js';
import { notifyDataChanged } from '../state/store.js';

const PALETTE = ['#1B63E3', '#0E9C8A', '#7C5CE0', '#D97706', '#EC4899', '#0EA5E9', '#65A30D', '#DC2626'];

export async function openCategoriesManager({ onChange } = {}) {
  const host = h('div', { class: 'stack' });
  let busy = false;

  const nameInput = h('input', {
    class: 'input',
    type: 'text',
    placeholder: 'اسم التصنيف الجديد',
    attrs: { 'aria-label': 'اسم التصنيف الجديد', maxlength: '40' },
  });

  const addButton = h('button', {
    class: 'btn btn--primary',
    attrs: { type: 'button' },
    on: { click: add },
  }, icon('plus'), h('span', { text: 'إضافة' }));

  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); add(); }
  });

  async function add() {
    const name = nameInput.value.trim();
    if (!name) { toastError('اكتب اسم التصنيف'); return; }
    if (busy) return;
    busy = true;
    try {
      const existing = await listCategories();
      await createCategory({ name, color: PALETTE[existing.length % PALETTE.length], sortOrder: existing.length });
      nameInput.value = '';
      notifyDataChanged();
      onChange?.();
      await draw();
      toastOk(`أُضيف التصنيف «${name}»`);
    } catch (error) {
      toastError(error.message);
    } finally {
      busy = false;
    }
  }

  async function rename(category) {
    const next = await promptDialog({
      title: 'تعديل اسم التصنيف',
      label: 'الاسم',
      value: category.name,
      confirmLabel: 'حفظ',
      hint: 'تغيير الاسم لا يمسّ الأصناف المرتبطة به.',
    });
    if (!next || next.trim() === category.name) return;
    try {
      await updateCategory(category.id, { name: next.trim() });
      notifyDataChanged();
      onChange?.();
      await draw();
      toastOk('تم تعديل التصنيف');
    } catch (error) {
      toastError(error.message);
    }
  }

  async function remove(category, count) {
    const ok = await confirmDialog({
      title: 'حذف التصنيف',
      message: count > 0
        ? `التصنيف «${category.name}» يحتوي ${count} صنفاً. انقل الأصناف أولاً ثم احذفه.`
        : `سيتم حذف التصنيف «${category.name}».`,
      confirmLabel: 'حذف',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteCategory(category.id);
      notifyDataChanged();
      onChange?.();
      await draw();
      toastOk('تم حذف التصنيف');
    } catch (error) {
      toastError(error.message);
    }
  }

  /** نقل كل منتجات تصنيف إلى تصنيف آخر */
  async function moveAll(category, categories, products) {
    const targets = categories.filter((item) => item.id !== category.id);
    if (targets.length === 0) { toastError('أضف تصنيفاً آخر أولاً'); return; }

    const select = h('select', { class: 'input', attrs: { 'aria-label': 'التصنيف الهدف' } },
      ...targets.map((item) => h('option', { attrs: { value: item.id }, text: item.name }))
    );

    const modal = openModal({
      title: `نقل منتجات «${category.name}»`,
      body: [
        h('p', { class: 'field__hint', text: 'تُنقل كل منتجات هذا التصنيف إلى التصنيف الذي تختاره.' }),
        select,
      ],
      footer: [
        h('button', {
          class: 'btn btn--primary',
          attrs: { type: 'button' },
          on: {
            click: async () => {
              const target = select.value;
              const rows = products.filter((product) => product.categoryId === category.id);
              for (const product of rows) {
                await updateProduct(product.id, { categoryId: target });
              }
              notifyDataChanged();
              onChange?.();
              modal.close();
              await draw();
              toastOk(`نُقل ${rows.length} صنفاً`);
            },
          },
        }, h('span', { text: 'نقل' })),
        h('button', { class: 'btn btn--ghost', attrs: { type: 'button' }, text: 'إلغاء', on: { click: () => modal.close() } }),
      ],
    });
  }

  async function draw() {
    const [categories, products] = await Promise.all([listCategories(), listProducts()]);
    const active = products.filter((product) => product.isActive !== false);

    host.replaceChildren(
      h('div', { class: 'stack', style: { gap: '8px' } },
        h('div', { class: 'field' },
          h('label', { class: 'field__label', text: 'إضافة تصنيف' }),
          h('div', { style: { display: 'flex', gap: '8px' } }, nameInput, addButton)
        ),
        categories.length === 0
          ? h('p', { class: 'field__hint', text: 'لا توجد تصنيفات بعد.' })
          : h('div', null, ...categories.map((category) => {
              const count = active.filter((product) => product.categoryId === category.id).length;
              return h('div', { class: 'catrow' },
                h('span', { class: 'catrow__dot', style: { background: category.color || '#94A3B8' } }),
                h('div', null,
                  h('div', { class: 'catrow__name', text: category.name }),
                  h('div', { class: 'catrow__count', text: `${count} ${count === 1 ? 'صنف' : 'أصناف'}` })
                ),
                h('div', { class: 'catrow__acts' },
                  h('button', {
                    class: 'pcard__btn',
                    attrs: { type: 'button', 'aria-label': `تعديل ${category.name}` },
                    on: { click: () => rename(category) },
                  }, icon('pencil')),
                  h('button', {
                    class: 'pcard__btn',
                    attrs: { type: 'button', 'aria-label': `نقل منتجات ${category.name}` },
                    on: { click: () => moveAll(category, categories, active) },
                  }, icon('layers')),
                  h('button', {
                    class: 'pcard__btn pcard__btn--danger',
                    attrs: { type: 'button', 'aria-label': `حذف ${category.name}` },
                    on: { click: () => remove(category, count) },
                  }, icon('trash'))
                )
              );
            }))
      )
    );
  }

  await draw();

  return openModal({
    title: 'إدارة التصنيفات',
    size: 'lg',
    body: host,
    footer: [
      h('button', {
        class: 'btn btn--primary',
        attrs: { type: 'button' },
        text: 'تم',
        on: { click: () => { onChange?.(); document.querySelector('#modal-region .icon-btn')?.click(); } },
      }),
    ],
  });
}
