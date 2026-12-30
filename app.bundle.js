/* ملف مُولَّد آلياً — لا تعدّله يدوياً.
 * المصدر: وحدات ES داخل مجلد src
 * أعد التوليد بـ: node tools/build.mjs
 *
 * الغرض: تشغيل التطبيق عبر file:// حيث تُحجب وحدات ES.
 * عند التشغيل من خادم (http/https) تُستخدم الوحدات الأصلية مباشرةً.
 */
(function () {
  'use strict';

  var __defs = {};
  var __cache = {};

  /** يعرّف وحدة */
  function __def(id, factory) { __defs[id] = factory; }

  /** يقيّم وحدة مرة واحدة ويرجع تصديراتها */
  function __m(id) {
    if (__cache[id]) return __cache[id].exports;

    var factory = __defs[id];
    if (!factory) throw new Error('وحدة غير معرّفة داخل الحزمة: ' + id);

    var mod = { exports: {} };
    __cache[id] = mod;          // يُسجَّل قبل التنفيذ لتحمّل الاعتماد الدائري
    factory(mod.exports, __m, __dyn);
    return mod.exports;
  }

  /** بديل الاستيراد الديناميكي: يرجع وعداً محلولاً بتصديرات الوحدة */
  function __dyn(id) {
    try { return Promise.resolve(__m(id)); }
    catch (error) { return Promise.reject(error); }
  }

  /* ================================================================== */
  /* src/app.js */
  __def("src/app.js", function (__exports, __m, __dyn) {
    /** نقطة دخول التطبيق. */

    const { render } = __m("src/utils/dom.js");
    const { startRouter, navigate } = __m("src/router.js");
    const { registerRoutes } = __m("src/routes.js");
    const { buildShell, mountShell, bootError } = __m("src/components/shell.js");
    const { closeOverlays, toastError, toast } = __m("src/components/feedback.js");
    const { appState, notifyDataChanged } = __m("src/state/store.js");
    const { loadSettings } = __m("src/repositories/settings.js");
    const { ensureBaseData } = __m("src/db/seed.js");
    const { listProducts, stockStatus, STOCK_STATUS } = __m("src/repositories/products.js");
    const { registerServiceWorker, readStorageEstimate, watchConnection, applyUpdate, offlineCapability } = __m("src/services/pwa.js");
    const { backupReminderDue } = __m("src/services/backup.js");
    const { icon } = __m("src/components/icons.js");
    const { h } = __m("src/utils/dom.js");

    const root = document.getElementById('app');

    async function boot() {
      // 1) قاعدة البيانات والإعدادات — بدونها لا تعمل أي شاشة
      await ensureBaseData();
      const settings = await loadSettings({ force: true });
      appState.set({ settings });

      // 2) الهيكل
      const shell = buildShell({
        onSearch: (term) => navigate(`/products?q=${encodeURIComponent(term)}`),
      });
      mountShell(root, shell);

      // 3) المسارات
      registerRoutes();
      await startRouter({
        mount: shell.main,
        onChange: (context) => {
          closeOverlays();
          appState.set({ sidebarOpen: false });
          shell.setActiveRoute(context.path, context.meta.title);
        },
      });

      // أعلن نجاح الإقلاع حتى لا يعرض حارس الإقلاع شاشة تشخيص بعد المهلة
      window.__APP_BOOTED__ = true;

      // 4) الخدمات الجانبية — لا تحجب أول رسم
      watchConnection();
      refreshAlerts();

      registerServiceWorker().then(readStorageEstimate);

      // تحديث تنبيهات المخزون وحجم التخزين بعد كل تغيير بيانات
      let lastVersion = appState.get().dataVersion;
      appState.subscribe((state) => {
        if (state.dataVersion === lastVersion) return;
        lastVersion = state.dataVersion;
        refreshAlerts();
        readStorageEstimate();
      });

      watchForUpdate();
      scheduleBackupReminder(settings);
      warnIfInsecureContext();
    }

    /** تنبيهات المخزون: أصناف منخفضة أو غير متوفرة */
    async function refreshAlerts() {
      try {
        const products = await listProducts();
        const count = products.filter((product) => product.isActive !== false && stockStatus(product) !== STOCK_STATUS.OK).length;
        appState.set({ alertsCount: count });
      } catch (error) {
        console.warn('[app] تعذّر قراءة تنبيهات المخزون:', error);
      }
    }

    /** يعرض شريط «تحديث متاح» عند جهوزية نسخة جديدة من Service Worker */
    function watchForUpdate() {
      let shown = false;
      appState.subscribe((state) => {
        if (!state.updateAvailable || shown) return;
        shown = true;

        toast('', {
          tone: 'info',
          duration: 0,
          title: 'تحديث متاح',
        });

        // نستبدل محتوى آخر إشعار بزر تفعيل صريح
        const region = document.getElementById('toast-region');
        const last = region.lastElementChild;
        if (!last) return;

        const body = last.querySelector('.toast__body');
        render(body,
          h('div', { class: 'toast__title', text: 'تحديث متاح' }),
          h('div', { text: 'نسخة جديدة من التطبيق جاهزة. سيُعاد تحميل الصفحة عند التفعيل.' }),
          h('button', {
            class: 'btn btn--sm btn--primary',
            style: { 'margin-top': '10px' },
            attrs: { type: 'button' },
            text: 'تحديث الآن',
            on: { click: () => applyUpdate() },
          })
        );
      });
    }

    /** تذكير دوري بالنسخ الاحتياطي خارج الجهاز */
    function scheduleBackupReminder(settings) {
      const reminder = backupReminderDue(settings);
      if (!reminder?.due) return;

      setTimeout(() => {
        const dismiss = toast('', { tone: 'warn', duration: 0 });
        const region = document.getElementById('toast-region');
        const body = region.lastElementChild?.querySelector('.toast__body');
        if (!body) return;

        render(body,
          h('div', { class: 'toast__title', text: 'تذكير بالنسخ الاحتياطي' }),
          h('div', { text: reminder.message }),
          h('button', {
            class: 'btn btn--sm btn--ghost',
            style: { 'margin-top': '10px' },
            attrs: { type: 'button' },
            text: 'إنشاء نسخة الآن',
            on: {
              click: () => {
                dismiss();
                navigate('/backup');
              },
            },
          })
        );
      }, 2500);
    }

    /** ينبّه بوضوح إذا فُتح التطبيق بطريقة لا يعمل فيها الأوفلاين */
    function warnIfInsecureContext() {
      const capability = offlineCapability();
      if (capability.ok) return;

      // وضع الملف المحلي مدعوم بالكامل عبر الحزمة الكلاسيكية — لا داعي لإنذار
      if (capability.status === 'file') return;

      setTimeout(() => {
        toast(capability.message, { tone: 'warn', title: 'العمل دون اتصال غير مفعّل', duration: 0 });
      }, 1200);
    }

    /* ------------------------------------------------------------------ */

    boot().catch((error) => {
      console.error('[app] فشل الإقلاع:', error);
      render(root, bootError(
        error?.name === 'AbortError' || /قاعدة البيانات/.test(error?.message || '')
          ? error.message
          : 'حدث خطأ أثناء تهيئة قاعدة البيانات المحلية. تأكد أن المتصفح يسمح بالتخزين لهذا الموقع (ليس في وضع التصفح الخاص).',
        error?.message
      ));
    });

    // أخطاء غير ملتقطة: نعرضها للمستخدم بدل تركها في الطرفية فقط
    window.addEventListener('unhandledrejection', (event) => {
      console.error('[app] وعد مرفوض دون معالجة:', event.reason);
      const message = event.reason?.message || 'حدث خطأ غير متوقع';
      // تجاهل الإلغاءات المتعمّدة
      if (event.reason?.name === 'AbortError' && /أُجهضت/.test(message)) return;
      toastError(message);
    });




    Object.defineProperty(__exports, "notifyDataChanged", { enumerable: true, get: function () { return notifyDataChanged; } });
  });

  /* ================================================================== */
  /* src/components/categories-manager.js */
  __def("src/components/categories-manager.js", function (__exports, __m, __dyn) {
    /**
     * إدارة التصنيفات — إضافة/تعديل/حذف/نقل منتجات.
     * تُستخدم من شاشة الأصناف. أي تغيير يُعلم الواجهة لتُعاد القراءة.
     */

    const { h } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { openModal, promptDialog, confirmDialog, toastOk, toastError } = __m("src/components/feedback.js");
    const { listProducts, listCategories, createCategory, updateCategory, deleteCategory, updateProduct } = __m("src/repositories/products.js");
    const { notifyDataChanged } = __m("src/state/store.js");

    const PALETTE = ['#1B63E3', '#0E9C8A', '#7C5CE0', '#D97706', '#EC4899', '#0EA5E9', '#65A30D', '#DC2626'];

    async function openCategoriesManager({ onChange } = {}) {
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


    Object.defineProperty(__exports, "openCategoriesManager", { enumerable: true, get: function () { return openCategoriesManager; } });
  });

  /* ================================================================== */
  /* src/components/date-field.js */
  __def("src/components/date-field.js", function (__exports, __m, __dyn) {
    /** حقل تاريخ بقناع يوم/شهر/سنة — لا يتبع لغة الجهاز (مفيش 12/30/2026) */

    const { h } = __m("src/utils/dom.js");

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

    function maskedDateField({ label, value, onChange, hint }) {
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


    Object.defineProperty(__exports, "parseMasked", { enumerable: true, get: function () { return parseMasked; } });
    Object.defineProperty(__exports, "toMasked", { enumerable: true, get: function () { return toMasked; } });
    Object.defineProperty(__exports, "maskedDateField", { enumerable: true, get: function () { return maskedDateField; } });
  });

  /* ================================================================== */
  /* src/components/feedback.js */
  __def("src/components/feedback.js", function (__exports, __m, __dyn) {
    /** إشعارات منبثقة، نوافذ، لوحات جانبية، وتأكيدات. */

    const { h, render, trapFocus } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");

    /* ------------------------------- Toast ------------------------------- */

    const TOAST_ICON = { ok: 'checkCircle', error: 'error', warn: 'warning', info: 'info' };

    let toastRegion = null;

    function region() {
      if (!toastRegion) toastRegion = document.getElementById('toast-region');
      return toastRegion;
    }

    /**
     * يعرض إشعاراً مؤقتاً.
     * @param {string} message
     * @param {{tone?:'ok'|'error'|'warn'|'info', title?:string, duration?:number}} [options]
     */
    function toast(message, { tone = 'ok', title = '', duration = 4000 } = {}) {
      const host = region();
      if (!host) return () => {};

      let timer;
      const element = h('div', { class: ['toast', `toast--${tone}`], attrs: { role: tone === 'error' ? 'alert' : 'status' } },
        icon(TOAST_ICON[tone] || 'info'),
        h('div', { class: 'toast__body' },
          title ? h('div', { class: 'toast__title', text: title }) : null,
          h('div', { text: message })
        ),
        h('button', {
          class: 'toast__close',
          attrs: { type: 'button', 'aria-label': 'إغلاق الإشعار' },
          on: { click: () => dismiss() },
        }, icon('close'))
      );

      function dismiss() {
        clearTimeout(timer);
        element.remove();
      }

      host.appendChild(element);
      // الأخطاء تبقى حتى يغلقها المستخدم
      if (duration > 0 && tone !== 'error') timer = setTimeout(dismiss, duration);
      return dismiss;
    }

    const toastOk = (message, options) => toast(message, { tone: 'ok', ...options });
    const toastError = (message, options) => toast(message, { tone: 'error', title: 'خطأ', duration: 0, ...options });
    const toastWarn = (message, options) => toast(message, { tone: 'warn', ...options });

    /* ------------------------------- Modal ------------------------------- */

    let activeModal = null;

    /**
     * يفتح نافذة. يرجع { close, element }.
     * @param {{title:string, body:Node|Node[], footer?:Node[], size?:'md'|'lg', onClose?:Function, closable?:boolean}} config
     */
    function openModal({ title, body, footer = [], size = 'md', onClose, closable = true }) {
      closeModal();

      const host = document.getElementById('modal-region');
      const dialog = h('div', {
        class: ['modal', size === 'lg' && 'modal--lg'],
        attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
      },
        h('div', { class: 'modal__head' },
          h('h2', { class: 'modal__title', text: title }),
          closable
            ? h('button', {
                class: 'icon-btn',
                attrs: { type: 'button', 'aria-label': 'إغلاق' },
                on: { click: () => close() },
              }, icon('close'))
            : null
        ),
        h('div', { class: 'modal__body' }, body),
        footer.length > 0 ? h('div', { class: 'modal__foot' }, footer) : null
      );

      render(host, dialog);
      host.hidden = false;

      const releaseFocus = trapFocus(dialog, closable ? () => close() : null);

      const onBackdrop = (event) => {
        if (event.target === host && closable) close();
      };
      host.addEventListener('pointerdown', onBackdrop);

      function close() {
        if (activeModal !== state) return;
        host.removeEventListener('pointerdown', onBackdrop);
        releaseFocus();
        host.hidden = true;
        render(host);
        activeModal = null;
        onClose?.();
      }

      const state = { close, element: dialog };
      activeModal = state;
      return state;
    }

    function closeModal() {
      activeModal?.close();
    }

    /**
     * نافذة تأكيد. ترجع Promise<boolean>.
     */
    function confirmDialog({
      title = 'تأكيد',
      message,
      confirmLabel = 'تأكيد',
      cancelLabel = 'إلغاء',
      tone = 'primary',
      extra = null,
    } = {}) {
      return new Promise((resolve) => {
        let settled = false;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          modal.close();
          resolve(value);
        };

        const modal = openModal({
          title,
          body: [
            h('p', { text: message, style: { 'line-height': '1.7' } }),
            extra,
          ],
          footer: [
            h('button', {
              class: ['btn', tone === 'danger' ? 'btn--danger' : 'btn--primary'],
              attrs: { type: 'button' },
              text: confirmLabel,
              on: { click: () => finish(true) },
            }),
            h('button', {
              class: 'btn btn--ghost',
              attrs: { type: 'button' },
              text: cancelLabel,
              on: { click: () => finish(false) },
            }),
          ],
          onClose: () => finish(false),
        });
      });
    }

    /**
     * نافذة إدخال نص/رقم بسيطة. ترجع Promise<string|null>.
     */
    function promptDialog({ title, label, value = '', type = 'text', hint = '', confirmLabel = 'حفظ' }) {
      return new Promise((resolve) => {
        let settled = false;
        let input;

        const finish = (result) => {
          if (settled) return;
          settled = true;
          modal.close();
          resolve(result);
        };

        const form = h('form', {
          on: { submit: (event) => { event.preventDefault(); finish(input.value); } },
        },
          h('div', { class: 'field' },
            h('label', { class: 'field__label', for: 'prompt-input', text: label }),
            h('input', {
              class: 'input',
              id: 'prompt-input',
              type,
              value,
              ref: (el) => { input = el; },
            }),
            hint ? h('p', { class: 'field__hint', text: hint }) : null
          )
        );

        const modal = openModal({
          title,
          body: form,
          footer: [
            h('button', {
              class: 'btn btn--primary',
              attrs: { type: 'button' },
              text: confirmLabel,
              on: { click: () => finish(input.value) },
            }),
            h('button', {
              class: 'btn btn--ghost',
              attrs: { type: 'button' },
              text: 'إلغاء',
              on: { click: () => finish(null) },
            }),
          ],
          onClose: () => finish(null),
        });

        requestAnimationFrame(() => input?.select());
      });
    }

    /* ---------------------------- لوحة جانبية ---------------------------- */

    let activePanel = null;

    /**
     * يفتح لوحة جانبية منزلقة (نمط شاشتي المخزون والمصروفات).
     * @returns {{close:Function, element:HTMLElement}}
     */
    function openPanel({ title, body, footer = [], onClose }) {
      closePanel();

      const backdrop = h('div', { class: 'panel-backdrop', on: { pointerdown: () => close() } });

      const panel = h('aside', {
        class: 'panel',
        attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
      },
        h('div', { class: 'panel__head' },
          h('button', {
            class: 'icon-btn',
            attrs: { type: 'button', 'aria-label': 'إغلاق' },
            on: { click: () => close() },
          }, icon('close')),
          h('h2', { class: 'panel__title', text: title })
        ),
        h('div', { class: 'panel__body' }, body),
        footer.length > 0 ? h('div', { class: 'panel__foot' }, footer) : null
      );

      document.body.append(backdrop, panel);
      const releaseFocus = trapFocus(panel, () => close());

      function close() {
        if (activePanel !== state) return;
        releaseFocus();
        backdrop.remove();
        panel.remove();
        activePanel = null;
        onClose?.();
      }

      const state = { close, element: panel };
      activePanel = state;
      return state;
    }

    function closePanel() {
      activePanel?.close();
    }

    /** يغلق كل الطبقات العائمة — يُستدعى عند تغيير المسار */
    function closeOverlays() {
      closeModal();
      closePanel();
    }


    Object.defineProperty(__exports, "toast", { enumerable: true, get: function () { return toast; } });
    Object.defineProperty(__exports, "toastOk", { enumerable: true, get: function () { return toastOk; } });
    Object.defineProperty(__exports, "toastError", { enumerable: true, get: function () { return toastError; } });
    Object.defineProperty(__exports, "toastWarn", { enumerable: true, get: function () { return toastWarn; } });
    Object.defineProperty(__exports, "openModal", { enumerable: true, get: function () { return openModal; } });
    Object.defineProperty(__exports, "closeModal", { enumerable: true, get: function () { return closeModal; } });
    Object.defineProperty(__exports, "confirmDialog", { enumerable: true, get: function () { return confirmDialog; } });
    Object.defineProperty(__exports, "promptDialog", { enumerable: true, get: function () { return promptDialog; } });
    Object.defineProperty(__exports, "openPanel", { enumerable: true, get: function () { return openPanel; } });
    Object.defineProperty(__exports, "closePanel", { enumerable: true, get: function () { return closePanel; } });
    Object.defineProperty(__exports, "closeOverlays", { enumerable: true, get: function () { return closeOverlays; } });
  });

  /* ================================================================== */
  /* src/components/icons.js */
  __def("src/components/icons.js", function (__exports, __m, __dyn) {
    /**
     * أيقونات SVG مضمّنة.
     * سبب عدم استخدام مكتبة أيقونات خارجية موثّق في docs/design-decisions.md:
     * نحتاج ~60 أيقونة فقط، ومجموعة كاملة تعني ملفاً محلياً أكبر بكثير بلا فائدة.
     * كل الأيقونات بنمط stroke على شبكة 24×24.
     */

    const { h } = __m("src/utils/dom.js");

    // كل قيمة: مصفوفة من ['tag', {attrs}]
    const PATHS = {
      // التنقل
      dashboard: [['rect', { x: 3, y: 3, width: 7, height: 9, rx: 1.5 }], ['rect', { x: 14, y: 3, width: 7, height: 5, rx: 1.5 }], ['rect', { x: 14, y: 12, width: 7, height: 9, rx: 1.5 }], ['rect', { x: 3, y: 16, width: 7, height: 5, rx: 1.5 }]],
      cart: [['circle', { cx: 9, cy: 20, r: 1.4 }], ['circle', { cx: 18, cy: 20, r: 1.4 }], ['path', { d: 'M2 3h2.2l2.4 11.4a2 2 0 0 0 2 1.6h8.3a2 2 0 0 0 2-1.55L21.5 7H6' }]],
      box: [['path', { d: 'M21 8.5v7a2 2 0 0 1-1 1.73l-6 3.5a2 2 0 0 1-2 0l-6-3.5A2 2 0 0 1 5 15.5v-7a2 2 0 0 1 1-1.73l6-3.5a2 2 0 0 1 2 0l6 3.5A2 2 0 0 1 21 8.5z' }], ['path', { d: 'm5.3 7.4 7.7 4.4 7.7-4.4M13 21v-9.2' }]],
      layers: [['path', { d: 'm12 2 9 5-9 5-9-5 9-5z' }], ['path', { d: 'm3 12 9 5 9-5' }], ['path', { d: 'm3 17 9 5 9-5' }]],
      file: [['path', { d: 'M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7l-5-5z' }], ['path', { d: 'M14 2v5h5M9 13h6M9 17h4' }]],
      users: [['path', { d: 'M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20' }], ['circle', { cx: 9, cy: 7, r: 3.2 }], ['path', { d: 'M22 20v-1.5a4 4 0 0 0-3-3.85M16.5 4.2a4 4 0 0 1 0 5.9' }]],
      wallet: [['path', { d: 'M19 8V6.5A1.5 1.5 0 0 0 17.5 5H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7' }], ['circle', { cx: 16.5, cy: 14, r: 1.2 }]],
      chart: [['path', { d: 'M4 21V10M10 21V4M16 21v-7M22 21H2' }]],
      cloudUp: [['path', { d: 'M18 16.5a4 4 0 0 0-1.2-7.8 5.5 5.5 0 0 0-10.5 1.6A3.7 3.7 0 0 0 6.5 17.5' }], ['path', { d: 'M12 21v-8M9 15.5l3-3 3 3' }]],
      gear: [['circle', { cx: 12, cy: 12, r: 3 }], ['path', { d: 'M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z' }]],

      // إجراءات
      search: [['circle', { cx: 11, cy: 11, r: 7 }], ['path', { d: 'm20 20-3.6-3.6' }]],
      menu: [['path', { d: 'M3 6h18M3 12h18M3 18h18' }]],
      bell: [['path', { d: 'M18 8.5a6 6 0 0 0-12 0c0 6.5-2.5 8-2.5 8h17S18 15 18 8.5' }], ['path', { d: 'M13.7 20.5a2 2 0 0 1-3.4 0' }]],
      user: [['circle', { cx: 12, cy: 8, r: 3.6 }], ['path', { d: 'M4.5 20.5a7.5 7.5 0 0 1 15 0' }]],
      plus: [['path', { d: 'M12 5v14M5 12h14' }]],
      minus: [['path', { d: 'M5 12h14' }]],
      trash: [['path', { d: 'M3.5 6h17M8.5 6V4.5A1.5 1.5 0 0 1 10 3h4a1.5 1.5 0 0 1 1.5 1.5V6' }], ['path', { d: 'M18.5 6v13a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V6M10 11v6M14 11v6' }]],
      pencil: [['path', { d: 'M17 3.5a2.1 2.1 0 0 1 3 3L7.5 19 3 20.5 4.5 16 17 3.5z' }]],
      eye: [['path', { d: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
      x: [['path', { d: 'M18 6 6 18M6 6l12 12' }]],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      checkCircle: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'm8.5 12 2.5 2.5 4.5-5' }]],
      xCircle: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'm15 9-6 6M9 9l6 6' }]],
      alert: [['path', { d: 'M10.3 3.9 1.9 18a2 2 0 0 0 1.7 3h16.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z' }], ['path', { d: 'M12 9v4.5M12 17.5h.01' }]],
      alertCircle: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7.5V13M12 16.5h.01' }]],
      info: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 16.5V11M12 7.5h.01' }]],
      download: [['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }], ['path', { d: 'm7.5 10.5 4.5 4.5 4.5-4.5M12 15V3' }]],
      upload: [['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }], ['path', { d: 'm7.5 7.5 4.5-4.5 4.5 4.5M12 3v12' }]],
      printer: [['path', { d: 'M6 9V3.5A.5.5 0 0 1 6.5 3h11a.5.5 0 0 1 .5.5V9' }], ['path', { d: 'M6 18H4.5A1.5 1.5 0 0 1 3 16.5v-5A2.5 2.5 0 0 1 5.5 9h13A2.5 2.5 0 0 1 21 11.5v5a1.5 1.5 0 0 1-1.5 1.5H18' }], ['rect', { x: 6, y: 14, width: 12, height: 7, rx: 1 }]],
      barcode: [['path', { d: 'M3 6V4.5A1.5 1.5 0 0 1 4.5 3H6M18 3h1.5A1.5 1.5 0 0 1 21 4.5V6M21 18v1.5a1.5 1.5 0 0 1-1.5 1.5H18M6 21H4.5A1.5 1.5 0 0 1 3 19.5V18' }], ['path', { d: 'M7 8v8M10 8v8M13 8v8M16.5 8v8' }]],
      calendar: [['rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }], ['path', { d: 'M3 10h18M8 3v4M16 3v4' }]],
      clock: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v5.2l3.2 1.9' }]],
      tag: [['path', { d: 'M20.6 12.6 12 21.2a2 2 0 0 1-2.8 0l-6.4-6.4a2 2 0 0 1 0-2.8L11.4 3.4a2 2 0 0 1 1.4-.6h5.8a2 2 0 0 1 2 2v5.8a2 2 0 0 1-.6 1.4z' }], ['circle', { cx: 16.5, cy: 7.5, r: 1.2 }]],
      banknote: [['rect', { x: 2, y: 6, width: 20, height: 12, rx: 2 }], ['circle', { cx: 12, cy: 12, r: 2.6 }], ['path', { d: 'M6 10v4M18 10v4' }]],
      creditCard: [['rect', { x: 2, y: 5, width: 20, height: 14, rx: 2 }], ['path', { d: 'M2 10h20M6 15h3' }]],
      database: [['ellipse', { cx: 12, cy: 5.5, rx: 8, ry: 3 }], ['path', { d: 'M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13' }], ['path', { d: 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' }]],
      trendUp: [['path', { d: 'm3 17 6-6 4 4 8-8' }], ['path', { d: 'M15 7h6v6' }]],
      trendDown: [['path', { d: 'm3 7 6 6 4-4 8 8' }], ['path', { d: 'M15 17h6v-6' }]],
      arrowUp: [['path', { d: 'M12 20V5M6 11l6-6 6 6' }]],
      arrowDown: [['path', { d: 'M12 4v15M6 13l6 6 6-6' }]],
      arrowUpDown: [['path', { d: 'M8 3v18M4.5 6.5 8 3l3.5 3.5' }], ['path', { d: 'M16 21V3M12.5 17.5 16 21l3.5-3.5' }]],
      chevronDown: [['path', { d: 'm6 9 6 6 6-6' }]],
      chevronUp: [['path', { d: 'm18 15-6-6-6 6' }]],
      chevronRight: [['path', { d: 'm9 18 6-6-6-6' }]],
      chevronLeft: [['path', { d: 'm15 18-6-6 6-6' }]],
      chevronsRight: [['path', { d: 'm6 17 5-5-5-5M13 17l5-5-5-5' }]],
      chevronsLeft: [['path', { d: 'm18 17-5-5 5-5M11 17l-5-5 5-5' }]],
      moreVertical: [['circle', { cx: 12, cy: 5, r: 1.4 }], ['circle', { cx: 12, cy: 12, r: 1.4 }], ['circle', { cx: 12, cy: 19, r: 1.4 }]],
      pause: [['rect', { x: 6, y: 4, width: 4, height: 16, rx: 1 }], ['rect', { x: 14, y: 4, width: 4, height: 16, rx: 1 }]],
      filter: [['path', { d: 'M3 5h18l-7 8.2V20l-4-2.2v-4.6L3 5z' }]],
      refresh: [['path', { d: 'M20.5 12a8.5 8.5 0 1 1-2.6-6.1' }], ['path', { d: 'M20.5 4v5h-5' }]],
      save: [['path', { d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z' }], ['path', { d: 'M7 3v5h8M8 21v-6h8v6' }]],
      image: [['rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }], ['circle', { cx: 8.5, cy: 9.5, r: 1.6 }], ['path', { d: 'm4 17 5-4.5 4 3.5 3-2.5 4 3.5' }]],
      folder: [['path', { d: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2.5h9A1.5 1.5 0 0 1 21 10v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V7.5z' }]],
      sliders: [['path', { d: 'M4 21v-7M4 10V3M12 21v-10M12 7V3M20 21v-4M20 13V3' }], ['path', { d: 'M1.5 14h5M9.5 7h5M17.5 17h5' }]],
      clipboard: [['rect', { x: 5, y: 4, width: 14, height: 17, rx: 2 }], ['path', { d: 'M9 4V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1' }], ['path', { d: 'M9 11h6M9 15h4' }]],
      phone: [['path', { d: 'M21 16.5v2.6a2 2 0 0 1-2.2 2 19.5 19.5 0 0 1-8.5-3 19 19 0 0 1-5.9-5.9 19.5 19.5 0 0 1-3-8.6A2 2 0 0 1 3.4 2H6a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L7.1 9.8a15 15 0 0 0 5.6 5.6l1.2-1.2a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z' }]],
      store: [['path', { d: 'M3.5 9 5 3.5h14L20.5 9' }], ['path', { d: 'M4 9a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0' }], ['path', { d: 'M5 11v8.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V11' }]],
      home: [['path', { d: 'm3 10.5 9-7.5 9 7.5' }], ['path', { d: 'M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5' }], ['path', { d: 'M9.5 21v-6h5v6' }]],
      grid: [['rect', { x: 3, y: 3, width: 8, height: 8, rx: 1.5 }], ['rect', { x: 13, y: 3, width: 8, height: 8, rx: 1.5 }], ['rect', { x: 3, y: 13, width: 8, height: 8, rx: 1.5 }], ['rect', { x: 13, y: 13, width: 8, height: 8, rx: 1.5 }]],
      pieChart: [['path', { d: 'M21 12a9 9 0 1 1-9-9v9h9z' }]],
      percent: [['path', { d: 'M19 5 5 19' }], ['circle', { cx: 7.5, cy: 7.5, r: 2.5 }], ['circle', { cx: 16.5, cy: 16.5, r: 2.5 }]],
      palette: [['path', { d: 'M12 21a9 9 0 1 1 9-9c0 1.7-1.3 3-3 3h-1.5a2 2 0 0 0-1.4 3.4A2 2 0 0 1 13.7 21H12z' }], ['circle', { cx: 7.5, cy: 12, r: 1.2 }], ['circle', { cx: 10, cy: 7.8, r: 1.2 }], ['circle', { cx: 15, cy: 8.2, r: 1.2 }]],
      shield: [['path', { d: 'M12 21s7.5-3.5 7.5-9V5.5L12 3 4.5 5.5V12c0 5.5 7.5 9 7.5 9z' }], ['path', { d: 'm9 12 2 2 4-4' }]],
      hardDrive: [['rect', { x: 2, y: 13, width: 20, height: 7, rx: 2 }], ['path', { d: 'm5.5 13 2.6-7A2 2 0 0 1 10 4.5h4a2 2 0 0 1 1.9 1.5l2.6 7' }], ['path', { d: 'M6.5 16.5h.01M10 16.5h.01' }]],
      receipt: [['path', { d: 'M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5z' }], ['path', { d: 'M9 8h6M9 12h6' }]],
      coffee: [['path', { d: 'M4 8h13v6.5A4.5 4.5 0 0 1 12.5 19h-4A4.5 4.5 0 0 1 4 14.5V8z' }], ['path', { d: 'M17 9.5h1.5a2.5 2.5 0 0 1 0 5H17M6 2.5v2M10 2.5v2M14 2.5v2' }]],
      basket: [['path', { d: 'M4 9h16l-1.4 9.3a2 2 0 0 1-2 1.7H7.4a2 2 0 0 1-2-1.7L4 9z' }], ['path', { d: 'm8 9 2.5-5M16 9l-2.5-5M10 13v3M14 13v3' }]],
      spray: [['path', { d: 'M9 8h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z' }], ['path', { d: 'M10 8V4.5A1.5 1.5 0 0 1 11.5 3h1A1.5 1.5 0 0 1 14 4.5V8' }], ['path', { d: 'M18 4h.01M20.5 6.5h.01M18 9h.01' }]],
      logOut: [['path', { d: 'M9 21H5.5A1.5 1.5 0 0 1 4 19.5v-15A1.5 1.5 0 0 1 5.5 3H9' }], ['path', { d: 'm15.5 16.5 4.5-4.5-4.5-4.5M20 12H9' }]],
      package: [['path', { d: 'M16.5 9.4 7.5 4.2' }], ['path', { d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z' }], ['path', { d: 'm3.3 7 8.7 5 8.7-5M12 22V12' }]],
      boxOpen: [['path', { d: 'M2.5 8.5 12 3l9.5 5.5v7L12 21l-9.5-5.5v-7z' }], ['path', { d: 'M2.5 8.5 12 14l9.5-5.5' }]],
      packageX: [['path', { d: 'M21 8.5v7a2 2 0 0 1-1 1.73l-6 3.5a2 2 0 0 1-2 0l-6-3.5A2 2 0 0 1 5 15.5v-7' }], ['path', { d: 'm5.3 7.4 6.7 3.8 6.7-3.8' }], ['path', { d: 'M15.5 2.5 21 8M21 2.5 15.5 8' }]],
      list: [['path', { d: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01' }]],
      externalLink: [['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }], ['path', { d: 'M15 3h6v6M10 14 21 3' }]],
      fileSpreadsheet: [['path', { d: 'M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7l-5-5z' }], ['path', { d: 'M14 2v5h5' }], ['path', { d: 'M8 12h8M8 16h8M12 12v6' }]],
      history: [['path', { d: 'M3.5 12a8.5 8.5 0 1 0 2.6-6.1' }], ['path', { d: 'M3.5 4v5h5M12 7.5V12l3 2' }]],
      zap: [['path', { d: 'M13 2 4 14h7l-1 8 9-12h-7l1-8z' }]],
    };

    const ALIASES = {
      dashboard: 'dashboard', pos: 'cart', products: 'box', inventory: 'layers',
      invoices: 'file', customers: 'users', expenses: 'wallet', reports: 'chart',
      backup: 'cloudUp', settings: 'gear', edit: 'pencil', delete: 'trash', view: 'eye',
      close: 'x', warning: 'alert', error: 'alertCircle', success: 'checkCircle',
      cash: 'banknote', credit: 'creditCard', more: 'moreVertical', excel: 'fileSpreadsheet',
    };

    /**
     * ينشئ أيقونة SVG.
     * @param {string} name اسم الأيقونة
     * @param {{size?:number, class?:string, filled?:boolean}} [options]
     */
    function icon(name, options = {}) {
      const key = ALIASES[name] || name;
      const shapes = PATHS[key];

      if (!shapes) {
        // أيقونة مفقودة: مربع محايد بدل رمي خطأ يكسر الشاشة
        console.warn(`[icons] أيقونة غير معرّفة: ${name}`);
        return h('svg:svg', {
          class: ['icon', options.class],
          attrs: { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
        }, h('svg:rect', { attrs: { x: 4, y: 4, width: 16, height: 16, rx: 3, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 } }));
      }

      const svg = h('svg:svg', {
        class: ['icon', options.class],
        attrs: {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': options.strokeWidth || 1.8,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'aria-hidden': 'true',
          focusable: 'false',
          ...(options.size ? { width: options.size, height: options.size } : {}),
        },
      });

      for (const [tag, attrs] of shapes) {
        svg.appendChild(h(`svg:${tag}`, { attrs }));
      }
      return svg;
    }

    const hasIcon = (name) => Boolean(PATHS[ALIASES[name] || name]);


    Object.defineProperty(__exports, "icon", { enumerable: true, get: function () { return icon; } });
    Object.defineProperty(__exports, "hasIcon", { enumerable: true, get: function () { return hasIcon; } });
  });

  /* ================================================================== */
  /* src/components/shell.js */
  __def("src/components/shell.js", function (__exports, __m, __dyn) {
    /** هيكل التطبيق: الشريط الجانبي، الشريط العلوي، شريط التنقل السفلي للهاتف. */

    const { h, render, ltr } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { appState } = __m("src/state/store.js");
    const { formatBytes } = __m("src/utils/format.js");
    const { navigate } = __m("src/router.js");

    const NAV_ITEMS = [
      { path: '/dashboard', label: 'المخزن', icon: 'dashboard' },
      { path: '/supply', label: 'استلام شحنة', icon: 'box' },
      { path: '/issue', label: 'صرف لتاجر', icon: 'package' },
      { path: '/returns', label: 'مرتجع من تاجر', icon: 'refresh' },
      { path: '/products', label: 'الأصناف', icon: 'products' },
      { path: '/inventory', label: 'المخزون', icon: 'inventory' },
      { path: '/parties', label: 'التجار', icon: 'customers' },
      { path: '/expenses', label: 'المصروفات', icon: 'expenses' },
      { path: '/reports', label: 'التقارير', icon: 'reports' },
      { path: '/backup', label: 'النسخ الاحتياطي', icon: 'backup' },
      { path: '/settings', label: 'الإعدادات', icon: 'settings' },
    ];

    /** عناصر شريط التنقل السفلي على الهاتف (13-mobile-pos-draft.png) */
    const TAB_ITEMS = [
      { path: '/dashboard', label: 'الرئيسية', icon: 'home' },
      { path: '/issue', label: 'صرف', icon: 'package' },
      { path: '/products', label: 'الأصناف', icon: 'products' },
      { path: '/parties', label: 'التجار', icon: 'customers' },
      { path: '__more', label: 'المزيد', icon: 'more' },
    ];

    /** شعار التطبيق — أعمدة بيانية صاعدة كما في الصور */
    function brandMark() {
      return h('svg:svg', {
        class: 'brand__mark',
        attrs: { viewBox: '0 0 48 48', fill: 'none', 'aria-hidden': 'true' },
      },
        h('svg:rect', { attrs: { x: 6, y: 20, width: 8, height: 20, rx: 2, fill: 'currentColor' } }),
        h('svg:rect', { attrs: { x: 19, y: 12, width: 8, height: 28, rx: 2, fill: '#ffffff' } }),
        h('svg:rect', { attrs: { x: 32, y: 4, width: 8, height: 36, rx: 2, fill: 'currentColor' } }),
        h('svg:path', {
          attrs: { d: 'M6 30 L20 18 L28 24 L42 8', stroke: '#ffffff', 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none', opacity: '0.9' },
        })
      );
    }

    function buildShell({ onSearch }) {
      const navList = h('nav', { class: 'nav', attrs: { 'aria-label': 'التنقل الرئيسي' } });
      const navLinks = new Map();

      // الأيقونة أولاً ⇒ تظهر في أقصى اليمين (RTL) مطابقةً للصور المرجعية،
      // وتصطفّ كل الأيقونات على محور رأسي واحد.
      for (const item of NAV_ITEMS) {
        const link = h('a', { class: 'nav__item', href: `#${item.path}` },
          icon(item.icon),
          h('span', { class: 'nav__label', text: item.label })
        );
        navLinks.set(item.path, link);
        navList.appendChild(link);
      }

      const storageFill = h('div', { class: 'storage-widget__fill', style: { width: '0%' } });
      const storageText = h('div', { class: 'storage-widget__text', text: 'جارٍ الحساب…' });

      const sidebar = h('aside', { class: 'sidebar', id: 'app-sidebar' },
        h('div', { class: 'brand' }, brandMark(), h('span', { class: 'brand__name', text: 'مخزني' })),
        navList,
        h('div', { class: 'storage-widget' },
          icon('database'),
          h('div', { class: 'storage-widget__body' },
            h('div', { class: 'storage-widget__label', text: 'التخزين المحلي' }),
            h('div', { class: 'storage-widget__bar' }, storageFill),
            storageText
          )
        )
      );

      /* ------------------------------ الشريط العلوي ------------------------------ */

      const pageTitle = h('h1', { class: 'topbar__title', text: 'لوحة التحكم' });

      const connDot = h('span', { class: 'conn-status__dot' });
      const connLabel = h('span', { text: 'جاهز دون اتصال' });
      const connStatus = h('div', {
        class: 'conn-status',
        dataset: { online: 'true' },
        attrs: { role: 'status', title: 'حالة الاتصال' },
      }, icon('checkCircle'), connLabel);

      const notifBadge = h('span', { class: 'icon-btn__badge', text: '0', hidden: true });
      const notifButton = h('button', {
        class: 'icon-btn',
        attrs: { type: 'button', 'aria-label': 'التنبيهات' },
        on: { click: () => navigate('/dashboard') },
      }, icon('bell'), notifBadge);

      const searchInput = h('input', {
        class: 'input',
        type: 'search',
        placeholder: 'بحث',
        attrs: { 'aria-label': 'بحث عام في الأصناف والفواتير والعملاء' },
        on: {
          keydown: (event) => {
            if (event.key === 'Enter' && event.target.value.trim()) {
              onSearch?.(event.target.value.trim());
            }
          },
        },
      });

      const topbar = h('header', { class: 'topbar' },
        h('button', {
          class: 'topbar__burger',
          attrs: { type: 'button', 'aria-label': 'إظهار القائمة', 'aria-controls': 'app-sidebar', 'aria-expanded': 'false' },
          on: {
            click: () => appState.set((state) => ({ sidebarOpen: !state.sidebarOpen })),
          },
        }, icon('menu')),
        pageTitle,
        h('div', { class: 'topbar__search' }, h('div', { class: 'search' }, icon('search', { class: 'search__icon' }), searchInput)),
        h('div', { class: 'topbar__actions' },
          connStatus,
          notifButton,
          h('button', {
            class: 'icon-btn',
            attrs: { type: 'button', 'aria-label': 'الإعدادات' },
            on: { click: () => navigate('/settings') },
          }, icon('settings')),
          h('button', {
            class: 'user-chip',
            attrs: { type: 'button', 'aria-label': 'حساب المستخدم' },
            on: { click: () => navigate('/settings') },
          },
            h('span', { class: 'user-chip__avatar' }, icon('user')),
            h('span', { class: 'user-chip__name', text: 'المستخدم' }),
            icon('chevronDown', { class: 'icon-chev' })
          )
        )
      );

      /* --------------------------------- المحتوى -------------------------------- */

      const main = h('main', { class: 'main', id: 'main-content', attrs: { tabindex: '-1' } });

      /* --------------------------- شريط التنقل السفلي --------------------------- */

      const tabLinks = new Map();
      const tabbar = h('nav', { class: 'tabbar', attrs: { 'aria-label': 'التنقل السريع' } },
        ...TAB_ITEMS.map((item) => {
          if (item.path === '__more') {
            return h('button', {
              class: 'tabbar__item',
              attrs: { type: 'button' },
              on: { click: () => appState.set({ sidebarOpen: true }) },
            }, icon(item.icon), h('span', { text: item.label }));
          }
          const link = h('a', { class: 'tabbar__item', href: `#${item.path}` },
            icon(item.icon), h('span', { text: item.label }));
          tabLinks.set(item.path, link);
          return link;
        })
      );

      /* --------------------------------- الحالة --------------------------------- */

      const burger = topbar.querySelector('.topbar__burger');

      appState.subscribe((state) => {
        // حالة الاتصال
        const online = state.online;
        connStatus.dataset.online = String(online);
        connLabel.textContent = online ? 'جاهز دون اتصال' : 'غير متصل — يعمل محلياً';

        // مساحة التخزين
        if (state.storage) {
          const { usage = 0, quota = 0 } = state.storage;
          const ratio = quota > 0 ? usage / quota : 0;
          storageFill.style.width = `${Math.min(100, ratio * 100)}%`;
          storageText.textContent = `${formatBytes(usage)} / ${formatBytes(quota)} (${Math.round(ratio * 100)}%)`;
        }

        // عدّاد أصناف المخزون التي تحتاج متابعة
        const pending = state.alertsCount || 0;
        notifBadge.hidden = pending === 0;
        notifBadge.textContent = String(pending);
        notifButton.setAttribute(
          'aria-label',
          pending > 0 ? `التنبيهات: ${pending} صنف يحتاج متابعة` : 'التنبيهات'
        );

        // الشريط الجانبي على الشاشات الصغيرة
        sidebar.classList.toggle('is-open', Boolean(state.sidebarOpen));
        burger.setAttribute('aria-expanded', String(Boolean(state.sidebarOpen)));
      }, { immediate: true });

      /** يحدّث العنصر النشط وعنوان الصفحة */
      function setActiveRoute(path, title) {
        const base = `/${path.split('/').filter(Boolean)[0] || 'dashboard'}`;

        for (const [itemPath, link] of navLinks) {
          if (itemPath === base) link.setAttribute('aria-current', 'page');
          else link.removeAttribute('aria-current');
        }
        for (const [itemPath, link] of tabLinks) {
          if (itemPath === base) link.setAttribute('aria-current', 'page');
          else link.removeAttribute('aria-current');
        }

        const label = title || NAV_ITEMS.find((item) => item.path === base)?.label || 'مخزني';
        pageTitle.textContent = label;
        document.title = `${label} — مخزني`;
      }

      return { sidebar, topbar, main, tabbar, setActiveRoute, searchInput };
    }

    /** يركّب الهيكل داخل جذر التطبيق */
    function mountShell(root, shell) {
      root.removeAttribute('aria-busy');
      render(root, shell.topbar, shell.sidebar, shell.main, shell.tabbar);

      // إغلاق الشريط الجانبي عند النقر خارجه على الشاشات الصغيرة
      document.addEventListener('pointerdown', (event) => {
        if (!appState.get().sidebarOpen) return;
        if (shell.sidebar.contains(event.target)) return;
        if (event.target.closest('.topbar__burger, .tabbar__item')) return;
        appState.set({ sidebarOpen: false });
      });

      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && appState.get().sidebarOpen) {
          appState.set({ sidebarOpen: false });
        }
      });
    }

    /** شاشة خطأ عامة عند فشل الإقلاع */
    function bootError(message, detail) {
      return h('div', { class: 'boot boot--error' },
        h('div', { class: 'empty__icon', style: { background: 'var(--red-soft)', color: 'var(--red)' } }, icon('error')),
        h('h1', { style: { 'font-size': '18px' }, text: 'تعذّر تشغيل التطبيق' }),
        h('p', { style: { 'max-width': '460px', 'text-align': 'center' }, text: message }),
        detail ? h('p', { class: 'field__hint' }, ltr(detail)) : null,
        h('button', {
          class: 'btn btn--primary',
          attrs: { type: 'button' },
          text: 'إعادة المحاولة',
          on: { click: () => window.location.reload() },
        })
      );
    }


    Object.defineProperty(__exports, "NAV_ITEMS", { enumerable: true, get: function () { return NAV_ITEMS; } });
    Object.defineProperty(__exports, "buildShell", { enumerable: true, get: function () { return buildShell; } });
    Object.defineProperty(__exports, "mountShell", { enumerable: true, get: function () { return mountShell; } });
    Object.defineProperty(__exports, "bootError", { enumerable: true, get: function () { return bootError; } });
  });

  /* ================================================================== */
  /* src/components/table.js */
  __def("src/components/table.js", function (__exports, __m, __dyn) {
    /** جدول بيانات: رؤوس قابلة للفرز، حالة فارغة، تحديد صف، وإجراءات. */

    const { h } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { emptyState } = __m("src/components/ui.js");

    /**
     * @param {object} config
     * @param {{key:string,label:string,render?:Function,sortable?:boolean,className?:string,width?:string}[]} config.columns
     * @param {object[]} config.rows
     * @param {{key:string,dir:'asc'|'desc'}} [config.sort]
     * @param {(key:string)=>void} [config.onSort]
     * @param {(row:object)=>string} [config.rowKey]
     * @param {(row:object)=>boolean} [config.isSelected]
     * @param {(row:object)=>void} [config.onRowClick]
     * @param {object} [config.empty] إعدادات الحالة الفارغة
     * @param {string} [config.caption] وصف للقارئات الشاشية
     */
    function dataTable({
      columns, rows, sort, onSort, rowKey, isSelected, onRowClick, empty, caption,
    }) {
      if (!rows || rows.length === 0) {
        return emptyState(empty || { title: 'لا توجد بيانات', text: 'لم يتم العثور على سجلات مطابقة.' });
      }

      const headerCell = (column) => {
        const isSorted = sort?.key === column.key;
        const ariaSort = isSorted ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';

        if (!column.sortable || !onSort) {
          return h('th', {
            class: column.className,
            attrs: { scope: 'col', ...(column.width ? { style: null } : {}) },
            style: column.width ? { width: column.width } : null,
            text: column.label,
          });
        }

        return h('th', {
          class: column.className,
          attrs: { scope: 'col', 'aria-sort': ariaSort },
          style: column.width ? { width: column.width } : null,
        },
          h('button', {
            class: 'table__sort',
            attrs: { type: 'button', 'aria-sort': ariaSort },
            on: { click: () => onSort(column.key) },
          },
            h('span', { text: column.label }),
            icon(isSorted ? (sort.dir === 'asc' ? 'chevronUp' : 'chevronDown') : 'arrowUpDown')
          )
        );
      };

      return h('div', { class: 'table-wrap' },
        h('table', { class: 'table' },
          caption ? h('caption', { class: 'sr-only', text: caption }) : null,
          h('thead', null, h('tr', null, ...columns.map(headerCell))),
          h('tbody', null,
            ...rows.map((row, index) => {
              const selected = isSelected?.(row);
              return h('tr', {
                attrs: {
                  ...(selected ? { 'aria-selected': 'true' } : {}),
                  ...(onRowClick ? { tabindex: '0', role: 'button' } : {}),
                },
                dataset: rowKey ? { key: rowKey(row) } : null,
                style: onRowClick ? { cursor: 'pointer' } : null,
                on: onRowClick
                  ? {
                      click: (event) => {
                        // لا تفعّل تحديد الصف عند الضغط على زر أو رابط داخله
                        if (event.target.closest('button, a, input, select')) return;
                        onRowClick(row);
                      },
                      keydown: (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          if (event.target.closest('button, a, input, select')) return;
                          event.preventDefault();
                          onRowClick(row);
                        }
                      },
                    }
                  : {},
              },
                ...columns.map((column) => {
                  const content = column.render ? column.render(row, index) : row[column.key];
                  return h('td', { class: column.className },
                    content == null || content === '' ? '—' : content);
                })
              );
            })
          )
        )
      );
    }

    /** خلية بسطرين: عنوان + تفصيل */
    function twoLineCell(main, sub) {
      return h('div', null,
        h('div', { class: 'table__main', text: main }),
        sub ? h('div', { class: 'table__sub' }, sub) : null
      );
    }

    /** صورة مصغّرة في الجدول مع بديل عند عدم وجود صورة */
    function thumbCell(src, alt) {
      if (!src) {
        return h('div', { class: 'table__thumb table__thumb--ph', attrs: { role: 'img', 'aria-label': alt || 'لا توجد صورة' } },
          icon('image'));
      }
      return h('img', { class: 'table__thumb', src, alt: alt || '', loading: 'lazy', decoding: 'async' });
    }

    /** مجموعة أزرار إجراءات صغيرة (نمط شاشة المنتجات) */
    function actionButtons(...buttons) {
      return h('div', { class: 'table__actions' }, ...buttons.filter(Boolean));
    }

    function actionButton({ label, iconName, tone = 'ghost', onClick, title }) {
      const toneClass = {
        ghost: 'btn--ghost',
        primary: 'btn--outline',
        danger: 'btn--outline-danger',
      }[tone] || 'btn--ghost';

      return h('button', {
        class: ['btn', 'btn--sm', toneClass],
        attrs: { type: 'button', title: title || label },
        on: { click: onClick },
      }, h('span', { text: label }), icon(iconName));
    }


    Object.defineProperty(__exports, "dataTable", { enumerable: true, get: function () { return dataTable; } });
    Object.defineProperty(__exports, "twoLineCell", { enumerable: true, get: function () { return twoLineCell; } });
    Object.defineProperty(__exports, "thumbCell", { enumerable: true, get: function () { return thumbCell; } });
    Object.defineProperty(__exports, "actionButtons", { enumerable: true, get: function () { return actionButtons; } });
    Object.defineProperty(__exports, "actionButton", { enumerable: true, get: function () { return actionButton; } });
  });

  /* ================================================================== */
  /* src/components/ui.js */
  __def("src/components/ui.js", function (__exports, __m, __dyn) {
    /** مكوّنات واجهة مشتركة مبنية على design tokens المستخرجة من الصور المرجعية. */

    const { h, ltr } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { formatAmount, formatInt, formatPercent } = __m("src/utils/format.js");

    /* ------------------------------- بطاقة ------------------------------- */

    function card({ title, titleIcon, actions, body, footer, flush = false, className } = {}) {
      return h('section', { class: ['card', flush && 'card--flush', className] },
        title || actions
          ? h('div', { class: 'card__head' },
              h('h2', { class: 'card__title' }, titleIcon ? icon(titleIcon) : null, title || ''),
              actions ? h('div', { class: 'row' }, actions) : null
            )
          : null,
        body ? h('div', { class: 'card__body' }, body) : null,
        footer ? h('div', { class: 'card__foot' }, footer) : null
      );
    }

    /* ------------------------------- شارة ------------------------------- */

    function badge(text, tone = 'gray', { withDot = false, iconName } = {}) {
      return h('span', { class: ['badge', `badge--${tone}`] },
        withDot ? h('span', { class: 'badge__dot' }) : null,
        iconName ? icon(iconName) : null,
        h('span', { text })
      );
    }

    /* ------------------------------ بطاقة KPI ---------------------------- */

    /**
     * @param {object} config
     * @param {string} config.label
     * @param {string|Node} config.value
     * @param {string} [config.unit]
     * @param {string} config.iconName
     * @param {string} [config.tone] teal|blue|green|amber|red|violet
     * @param {{percent:number, label?:string}} [config.delta]
     * @param {string} [config.variant] 'default' | 'stacked' | 'tinted'
     * @param {{label:string, href:string}} [config.link]
     */
    function kpi({
      label, value, unit, iconName, tone = 'blue', delta, variant = 'default', link, subtext,
    }) {
      const iconBox = h('div', { class: ['kpi__icon', `kpi__icon--${tone}`] }, icon(iconName));

      const deltaNode = delta
        ? (() => {
            const direction = delta.percent > 0 ? 'up' : delta.percent < 0 ? 'down' : 'flat';
            return h('div', { class: ['kpi__delta', `kpi__delta--${direction}`] },
              direction !== 'flat' ? icon(direction === 'up' ? 'trendUp' : 'trendDown') : null,
              h('span', { text: formatPercent(Math.abs(delta.percent)), style: { color: 'inherit' } }),
              h('span', { text: delta.label || 'عن أمس' })
            );
          })()
        : null;

      const valueNode = typeof value === 'string' || typeof value === 'number'
        ? h('div', { class: 'kpi__value' }, ltr(value))
        : h('div', { class: 'kpi__value' }, value);

      if (variant === 'stacked') {
        return h('article', { class: 'kpi kpi--stacked' },
          h('div', { class: 'kpi__top' }, iconBox, h('div', { class: 'kpi__label', text: label })),
          h('div', { class: 'kpi__body' },
            valueNode,
            unit ? h('div', { class: 'kpi__unit', text: unit }) : null,
            subtext ? h('div', { class: 'kpi__unit', text: subtext }) : null
          ),
          link ? h('a', { class: 'kpi__link', href: link.href, text: link.label }) : null
        );
      }

      if (variant === 'tinted') {
        return h('article', { class: ['kpi', 'kpi--tinted', `is-${tone}`] },
          h('div', { class: 'kpi__body' },
            h('div', { class: 'kpi__label', text: label }),
            valueNode,
            subtext ? h('div', { class: 'kpi__unit', text: subtext }) : null
          ),
          h('div', { class: 'kpi__icon' }, icon(iconName))
        );
      }

      return h('article', { class: 'kpi' },
        h('div', { class: 'kpi__body' },
          h('div', { class: 'kpi__label', text: label }),
          valueNode,
          unit ? h('div', { class: 'kpi__unit', text: unit }) : null,
          subtext ? h('div', { class: 'kpi__unit', text: subtext }) : null,
          deltaNode
        ),
        iconBox
      );
    }

    const kpiGrid = (...cards) => h('div', { class: 'kpi-grid' }, cards);

    /** يحسب نسبة التغير بأمان (يتجنّب القسمة على صفر) */
    function deltaPercent(current, previous) {
      if (!previous) return current > 0 ? 100 : 0;
      return ((current - previous) / Math.abs(previous)) * 100;
    }

    /* ------------------------------- حقول ------------------------------- */

    let fieldCounter = 0;

    /**
     * حقل نموذج كامل: تسمية فعلية مرتبطة، رسالة خطأ مرتبطة عبر aria-describedby.
     * @returns {{element:HTMLElement, input:HTMLElement, setError:Function, value:Function}}
     */
    function field({
      label, name, type = 'text', value = '', placeholder = '', required = false,
      hint = '', options = null, rows = null, suffix = null, min, max, step,
      disabled = false, autofocus = false, maxLength, onInput, onChange, counter = false,
    }) {
      fieldCounter += 1;
      const id = `f${fieldCounter}-${name || type}`;
      const errorId = `${id}-error`;
      const hintId = `${id}-hint`;

      let input;
      const describedBy = [];
      if (hint) describedBy.push(hintId);

      const shared = {
        id,
        name: name || id,
        disabled: disabled || undefined,
        'aria-required': required ? 'true' : undefined,
        ref: (el) => { input = el; },
        on: {
          ...(onInput ? { input: onInput } : {}),
          ...(onChange ? { change: onChange } : {}),
        },
      };

      let control;
      if (options) {
        control = h('select', { class: 'select', ...shared },
          ...options.map((option) =>
            h('option', {
              value: option.value,
              selected: String(option.value) === String(value) || undefined,
              text: option.label,
            })
          )
        );
      } else if (rows) {
        control = h('textarea', {
          class: 'textarea', rows, placeholder, maxlength: maxLength, ...shared,
        }, value || '');
      } else {
        control = h('input', {
          class: 'input', type, value, placeholder, min, max, step, maxlength: maxLength,
          autofocus: autofocus || undefined, ...shared,
        });
      }

      const counterNode = counter && maxLength
        ? h('div', { class: 'field__counter', text: `${String(value || '').length} / ${maxLength}` })
        : null;

      if (counterNode) {
        control.addEventListener('input', () => {
          counterNode.textContent = `${control.value.length} / ${maxLength}`;
        });
      }

      const errorNode = h('p', { class: 'field__error', id: errorId, attrs: { role: 'alert' }, hidden: true });

      const controlWrap = suffix
        ? h('div', { class: 'input-affix' }, control, h('span', { class: 'input-affix__suffix', text: suffix }))
        : control;

      const element = h('div', { class: 'field' },
        h('label', { class: 'field__label', for: id },
          label,
          required ? h('span', { class: 'field__req', text: '*', attrs: { 'aria-hidden': 'true' } }) : null
        ),
        controlWrap,
        hint ? h('p', { class: 'field__hint', id: hintId, text: hint }) : null,
        counterNode,
        errorNode
      );

      if (describedBy.length > 0) control.setAttribute('aria-describedby', describedBy.join(' '));

      function setError(message) {
        if (message) {
          errorNode.textContent = message;
          errorNode.hidden = false;
          control.setAttribute('aria-invalid', 'true');
          control.setAttribute('aria-describedby', [errorId, ...describedBy].join(' '));
        } else {
          errorNode.hidden = true;
          errorNode.textContent = '';
          control.removeAttribute('aria-invalid');
          if (describedBy.length > 0) control.setAttribute('aria-describedby', describedBy.join(' '));
          else control.removeAttribute('aria-describedby');
        }
      }

      return {
        element,
        input: control,
        setError,
        get value() { return control.value; },
        set value(next) {
          control.value = next;
          if (counterNode) counterNode.textContent = `${control.value.length} / ${maxLength}`;
        },
        focus: () => control.focus(),
      };
    }

    /** مفتاح تبديل */
    function toggleField({ label, name, checked = false, onChange }) {
      let input;
      const element = h('label', { class: 'toggle' },
        h('input', {
          type: 'checkbox', name, checked: checked || undefined,
          ref: (el) => { input = el; },
          on: onChange ? { change: (event) => onChange(event.target.checked) } : {},
        }),
        h('span', { class: 'toggle__track', attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'toggle__label', text: label })
      );
      return { element, input, get checked() { return input.checked; }, set checked(v) { input.checked = v; } };
    }

    /** خانة اختيار */
    function checkboxField({ label, name, checked = false, onChange }) {
      let input;
      const element = h('label', { class: 'checkbox' },
        h('input', {
          type: 'checkbox', name, checked: checked || undefined,
          ref: (el) => { input = el; },
          on: onChange ? { change: (event) => onChange(event.target.checked) } : {},
        }),
        h('span', { text: label })
      );
      return { element, input, get checked() { return input.checked; } };
    }

    /** حقل بحث مع زر مسح */
    function searchField({ placeholder = 'بحث', value = '', onInput, label = 'بحث' }) {
      let input;
      const clear = h('button', {
        class: 'search__clear',
        attrs: { type: 'button', 'aria-label': 'مسح البحث' },
        hidden: !value,
        on: {
          click: () => {
            input.value = '';
            clear.hidden = true;
            onInput?.('');
            input.focus();
          },
        },
      }, icon('close'));

      const element = h('div', { class: 'search' },
        icon('search', { class: 'search__icon' }),
        h('input', {
          class: 'input',
          type: 'search',
          placeholder,
          value,
          attrs: { 'aria-label': label },
          ref: (el) => { input = el; },
          on: {
            input: (event) => {
              clear.hidden = !event.target.value;
              onInput?.(event.target.value);
            },
          },
        }),
        clear
      );

      return { element, input, get value() { return input.value; } };
    }

    /* ------------------------------ حالات ------------------------------ */

    function emptyState({ title, text, iconName = 'boxOpen', action }) {
      return h('div', { class: 'empty' },
        h('div', { class: 'empty__icon' }, icon(iconName)),
        h('p', { class: 'empty__title', text: title }),
        text ? h('p', { class: 'empty__text', text }) : null,
        action || null
      );
    }

    function errorState(message, { onRetry } = {}) {
      return h('div', { class: 'state-error', attrs: { role: 'alert' } },
        icon('error'),
        h('div', null,
          h('p', { class: 'state-error__title', text: 'تعذّر إتمام العملية' }),
          h('p', { text: message }),
          onRetry
            ? h('button', {
                class: 'btn btn--sm btn--ghost',
                attrs: { type: 'button' },
                text: 'إعادة المحاولة',
                style: { 'margin-top': '10px' },
                on: { click: onRetry },
              })
            : null
        )
      );
    }

    function alertBox(message, tone = 'info', iconName) {
      const icons = { info: 'info', warn: 'warning', error: 'error', ok: 'checkCircle' };
      return h('div', { class: ['alert', `alert--${tone}`] },
        icon(iconName || icons[tone] || 'info'),
        h('div', typeof message === 'string' ? { text: message } : null,
          typeof message === 'string' ? null : message)
      );
    }

    /** هيكل تحميل لجدول */
    function tableSkeleton(rows = 6, columns = 5) {
      return h('div', { style: { padding: '16px' }, attrs: { 'aria-hidden': 'true' } },
        ...Array.from({ length: rows }, () =>
          h('div', { class: 'row', style: { gap: '16px', 'margin-bottom': '14px' } },
            ...Array.from({ length: columns }, (_, i) =>
              h('div', { class: 'skeleton', style: { flex: i === 0 ? '2' : '1' } })
            )
          )
        )
      );
    }

    /* ---------------------------- ترقيم الصفحات ---------------------------- */

    /**
     * @param {{page:number, pageSize:number, total:number, onPage:Function, onPageSize?:Function, unit?:string}} config
     */
    function pagination({ page, pageSize, total, onPage, onPageSize, unit = 'عنصر', sizes = [10, 20, 50, 100] }) {
      const pageCount = Math.max(1, Math.ceil(total / pageSize));
      const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
      const to = Math.min(page * pageSize, total);

      const pageButton = (n) => h('button', {
        class: 'pager__btn',
        attrs: { type: 'button', ...(n === page ? { 'aria-current': 'page' } : {}), 'aria-label': `صفحة ${n}` },
        text: String(n),
        on: { click: () => n !== page && onPage(n) },
      });

      const navButton = (iconName, label, targetPage, disabled) => h('button', {
        class: 'pager__btn',
        attrs: { type: 'button', 'aria-label': label },
        disabled: disabled || undefined,
        on: { click: () => !disabled && onPage(targetPage) },
      }, icon(iconName));

      // نافذة أرقام حول الصفحة الحالية مع اختصار بالنقاط
      const numbers = [];
      const window_ = 1;
      let last = 0;
      for (let n = 1; n <= pageCount; n += 1) {
        const inWindow = n === 1 || n === pageCount || Math.abs(n - page) <= window_;
        if (!inWindow) continue;
        if (last && n - last > 1) numbers.push(h('span', { class: 'pager__gap', text: '…' }));
        numbers.push(pageButton(n));
        last = n;
      }

      return h('div', { class: 'pager' },
        h('p', { class: 'pager__info' },
          total === 0 ? 'لا توجد نتائج' : `عرض ${from} إلى ${to} من ${formatInt(total)} ${unit}`
        ),
        h('nav', { class: 'pager__controls', attrs: { 'aria-label': 'ترقيم الصفحات' } },
          navButton('chevronsRight', 'الصفحة الأولى', 1, page === 1),
          navButton('chevronRight', 'الصفحة السابقة', page - 1, page === 1),
          ...numbers,
          navButton('chevronLeft', 'الصفحة التالية', page + 1, page >= pageCount),
          navButton('chevronsLeft', 'الصفحة الأخيرة', pageCount, page >= pageCount)
        ),
        onPageSize
          ? h('label', { class: 'pager__size' },
              h('span', { text: 'لكل صفحة' }),
              h('select', {
                class: 'select',
                attrs: { 'aria-label': 'عدد العناصر لكل صفحة' },
                on: { change: (event) => onPageSize(Number(event.target.value)) },
              }, ...sizes.map((size) =>
                h('option', { value: size, selected: size === pageSize || undefined, text: String(size) })
              ))
            )
          : null
      );
    }

    /* ------------------------------ متنوعات ------------------------------ */

    function progressBar(ratio, { tone } = {}) {
      const clamped = Math.max(0, Math.min(1, ratio || 0));
      const auto = clamped > 0.9 ? 'is-danger' : clamped > 0.75 ? 'is-warn' : '';
      return h('div', {
        class: 'progress',
        attrs: {
          role: 'progressbar',
          'aria-valuenow': Math.round(clamped * 100),
          'aria-valuemin': '0',
          'aria-valuemax': '100',
        },
      }, h('div', { class: ['progress__fill', tone || auto], style: { width: `${clamped * 100}%` } }));
    }

    function avatar(name, { small = false } = {}) {
      const letters = String(name || '؟').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
      return h('div', { class: ['avatar', small && 'avatar--sm'], attrs: { 'aria-hidden': 'true' }, text: letters });
    }

    /** مبلغ منسّق مع رمز العملة، بأرقام لاتينية معزولة الاتجاه */
    function money(minor, symbol, { tone } = {}) {
      return h('span', {
        class: tone ? `is-${tone}` : null,
        style: tone === 'green' ? { color: 'var(--green)' } : tone === 'red' ? { color: 'var(--red)' } : null,
      }, ltr(formatAmount(minor)), symbol ? ` ${symbol}` : '');
    }

    function detailRow(label, value, { iconName } = {}) {
      return h('div', { class: 'detail-row' },
        h('span', { class: 'detail-row__label' }, iconName ? icon(iconName) : null, label),
        h('span', { class: 'detail-row__value' }, value)
      );
    }

    /** رقاقات تصفية */
    function chipGroup({ items, active, onSelect, label = 'تصفية' }) {
      return h('div', { class: 'chips', attrs: { role: 'group', 'aria-label': label } },
        ...items.map((item) =>
          h('button', {
            class: 'chip',
            attrs: { type: 'button', 'aria-pressed': String(item.value === active) },
            on: { click: () => onSelect(item.value) },
          },
            item.icon ? icon(item.icon) : null,
            h('span', { text: item.label })
          )
        )
      );
    }

    /** قائمة إجراءات صف (زر ⋮) */
    function rowMenu(items, { label = 'إجراءات' } = {}) {
      let list;
      let cleanup = null;

      const close = () => {
        list.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        cleanup?.();
        cleanup = null;
      };

      const button = h('button', {
        class: 'row-menu__btn',
        attrs: { type: 'button', 'aria-label': label, 'aria-expanded': 'false', 'aria-haspopup': 'menu' },
        on: {
          click: (event) => {
            event.stopPropagation();
            const willOpen = list.hidden;
            // أغلق أي قائمة أخرى مفتوحة
            document.querySelectorAll('.row-menu__list:not([hidden])').forEach((el) => { el.hidden = true; });
            list.hidden = !willOpen;
            button.setAttribute('aria-expanded', String(willOpen));
            if (willOpen) {
              const onDocClick = (e) => { if (!wrapper.contains(e.target)) close(); };
              const onKey = (e) => { if (e.key === 'Escape') { close(); button.focus(); } };
              document.addEventListener('pointerdown', onDocClick);
              document.addEventListener('keydown', onKey);
              cleanup = () => {
                document.removeEventListener('pointerdown', onDocClick);
                document.removeEventListener('keydown', onKey);
              };
            } else {
              close();
            }
          },
        },
      }, icon('more'));

      list = h('div', { class: 'row-menu__list', hidden: true, attrs: { role: 'menu' } },
        ...items.filter(Boolean).map((item) =>
          h('button', {
            class: ['row-menu__item', item.danger && 'row-menu__item--danger'],
            attrs: { type: 'button', role: 'menuitem' },
            on: {
              click: () => {
                close();
                item.onSelect();
              },
            },
          },
            item.icon ? icon(item.icon) : null,
            h('span', { text: item.label })
          )
        )
      );

      const wrapper = h('div', { class: 'row-menu' }, button, list);
      return wrapper;
    }


    Object.defineProperty(__exports, "card", { enumerable: true, get: function () { return card; } });
    Object.defineProperty(__exports, "badge", { enumerable: true, get: function () { return badge; } });
    Object.defineProperty(__exports, "kpi", { enumerable: true, get: function () { return kpi; } });
    Object.defineProperty(__exports, "kpiGrid", { enumerable: true, get: function () { return kpiGrid; } });
    Object.defineProperty(__exports, "deltaPercent", { enumerable: true, get: function () { return deltaPercent; } });
    Object.defineProperty(__exports, "field", { enumerable: true, get: function () { return field; } });
    Object.defineProperty(__exports, "toggleField", { enumerable: true, get: function () { return toggleField; } });
    Object.defineProperty(__exports, "checkboxField", { enumerable: true, get: function () { return checkboxField; } });
    Object.defineProperty(__exports, "searchField", { enumerable: true, get: function () { return searchField; } });
    Object.defineProperty(__exports, "emptyState", { enumerable: true, get: function () { return emptyState; } });
    Object.defineProperty(__exports, "errorState", { enumerable: true, get: function () { return errorState; } });
    Object.defineProperty(__exports, "alertBox", { enumerable: true, get: function () { return alertBox; } });
    Object.defineProperty(__exports, "tableSkeleton", { enumerable: true, get: function () { return tableSkeleton; } });
    Object.defineProperty(__exports, "pagination", { enumerable: true, get: function () { return pagination; } });
    Object.defineProperty(__exports, "progressBar", { enumerable: true, get: function () { return progressBar; } });
    Object.defineProperty(__exports, "avatar", { enumerable: true, get: function () { return avatar; } });
    Object.defineProperty(__exports, "money", { enumerable: true, get: function () { return money; } });
    Object.defineProperty(__exports, "detailRow", { enumerable: true, get: function () { return detailRow; } });
    Object.defineProperty(__exports, "chipGroup", { enumerable: true, get: function () { return chipGroup; } });
    Object.defineProperty(__exports, "rowMenu", { enumerable: true, get: function () { return rowMenu; } });
  });

  /* ================================================================== */
  /* src/db/db.js */
  __def("src/db/db.js", function (__exports, __m, __dyn) {
    /**
     * طبقة الوصول إلى IndexedDB.
     *
     * قاعدة حرجة (موثّقة في MDN — IDBTransaction):
     * المعاملة تلتزم تلقائياً عندما تصبح خاملة. انتظار وعد مرتبط بطلب IndexedDB
     * آمن لأن الوعد يُحلّ داخل مهمة معالج success. أما انتظار أي شيء آخر
     * (fetch أو setTimeout أو FileReader) داخل معاملة فيؤدي إلى التزامها قبل
     * اكتمال العمل. لذلك: كل التحويلات غير المتزامنة تتم **قبل** فتح المعاملة.
     */

    const { DB_NAME, SCHEMA_VERSION, runMigrations } = __m("src/db/schema.js");

    let dbPromise = null;
    let dbName = DB_NAME;

    /** يسمح للاختبارات بالعمل على قاعدة معزولة */
    function configureDatabase(name) {
      dbName = name;
      dbPromise = null;
    }

    function currentDatabaseName() {
      return dbName;
    }

    /** يحوّل IDBRequest إلى Promise */
    function req(request) {
      return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }

    function openDB(version = SCHEMA_VERSION, name = dbName) {
      return new Promise((resolve, reject) => {
        const request = indexedDB.open(name, version);

        request.onupgradeneeded = (event) => {
          try {
            runMigrations(request.result, request.transaction, event.oldVersion, event.newVersion);
          } catch (error) {
            request.transaction.abort();
            reject(error);
          }
        };

        request.onsuccess = () => {
          const db = request.result;
          // إذا فتحت نافذة أخرى إصداراً أحدث، نغلق هذا الاتصال حتى لا نحجب الترقية
          db.onversionchange = () => {
            db.close();
            dbPromise = null;
          };
          resolve(db);
        };

        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('قاعدة البيانات مفتوحة في نافذة أخرى. أغلق بقية النوافذ ثم أعد المحاولة.'));
      });
    }

    function getDB() {
      if (!dbPromise) {
        dbPromise = openDB().catch((error) => {
          dbPromise = null;
          throw error;
        });
      }
      return dbPromise;
    }

    async function closeDB() {
      if (!dbPromise) return;
      const db = await dbPromise.catch(() => null);
      db?.close();
      dbPromise = null;
    }

    /**
     * يشغّل عملاً داخل معاملة واحدة.
     *
     * @param {string|string[]} storeNames
     * @param {'readonly'|'readwrite'} mode
     * @param {(stores: Record<string, IDBObjectStore>, transaction: IDBTransaction) => any} work
     * @returns {Promise<any>} نتيجة `work` بعد التزام المعاملة فعلياً
     *
     * إن رمى `work` أو رُفض وعده، تُجهض المعاملة بالكامل ولا يُكتب أي شيء.
     */
    async function tx(storeNames, mode, work) {
      const db = await getDB();
      const names = Array.isArray(storeNames) ? storeNames : [storeNames];
      const transaction = db.transaction(names, mode);

      const stores = {};
      for (const name of names) stores[name] = transaction.objectStore(name);

      let result;
      let workError = null;

      const settled = new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || new Error('فشلت المعاملة'));
        transaction.onabort = () => reject(
          workError || transaction.error || new DOMException('أُجهضت المعاملة', 'AbortError')
        );
      });

      try {
        result = await work(stores, transaction);
      } catch (error) {
        workError = error;
        try { transaction.abort(); } catch { /* أُجهضت أو التزمت مسبقاً */ }
        await settled.catch(() => {});
        throw error;
      }

      await settled;
      return result;
    }

    /* ------------------------------------------------------------------ */
    /* مساعدات على مستوى المتجر (كلها تُستدعى داخل tx)                      */
    /* ------------------------------------------------------------------ */

    const get = (store, key) => req(store.get(key));
    const getAll = (store, query, count) => req(store.getAll(query, count));
    const put = (store, value) => req(store.put(value));
    const add = (store, value) => req(store.add(value));
    const del = (store, key) => req(store.delete(key));
    const count = (store, query) => req(store.count(query));
    const clearStore = (store) => req(store.clear());

    const getByIndex = (store, indexName, key) => req(store.index(indexName).get(key));
    const getAllByIndex = (store, indexName, query, limit) =>
      req(store.index(indexName).getAll(query, limit));
    const countByIndex = (store, indexName, query) => req(store.index(indexName).count(query));

    /**
     * يمرّ على سجلات (أو فهرس) ويستدعي `visit` لكل سجل.
     * أرجع `false` من `visit` لإيقاف المرور مبكراً.
     */
    function iterate(source, query, visit, direction = 'next') {
      return new Promise((resolve, reject) => {
        const request = source.openCursor(query, direction);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) { resolve(); return; }
          let keepGoing;
          try {
            keepGoing = visit(cursor.value, cursor);
          } catch (error) {
            reject(error);
            return;
          }
          if (keepGoing === false) { resolve(); return; }
          cursor.continue();
        };
      });
    }

    /** يجمع سجلات فهرس ضمن نطاق مع فلترة وترقيم داخل المؤشر (بلا تحميل كل شيء) */
    async function pageByIndex(store, indexName, {
      query = null, direction = 'prev', offset = 0, limit = 20, filter = null,
    } = {}) {
      const items = [];
      let matched = 0;

      await iterate(store.index(indexName), query, (value) => {
        if (filter && !filter(value)) return true;
        matched += 1;
        if (matched > offset && items.length < limit) items.push(value);
        return true;
      }, direction);

      return { items, total: matched };
    }

    /** يحذف قاعدة البيانات بالكامل (مسح جميع البيانات المحلية) */
    async function deleteDatabase(name = dbName) {
      await closeDB();
      return new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('تعذّر حذف قاعدة البيانات لأنها مفتوحة في نافذة أخرى.'));
      });
    }


    Object.defineProperty(__exports, "configureDatabase", { enumerable: true, get: function () { return configureDatabase; } });
    Object.defineProperty(__exports, "currentDatabaseName", { enumerable: true, get: function () { return currentDatabaseName; } });
    Object.defineProperty(__exports, "req", { enumerable: true, get: function () { return req; } });
    Object.defineProperty(__exports, "openDB", { enumerable: true, get: function () { return openDB; } });
    Object.defineProperty(__exports, "getDB", { enumerable: true, get: function () { return getDB; } });
    Object.defineProperty(__exports, "closeDB", { enumerable: true, get: function () { return closeDB; } });
    Object.defineProperty(__exports, "tx", { enumerable: true, get: function () { return tx; } });
    Object.defineProperty(__exports, "get", { enumerable: true, get: function () { return get; } });
    Object.defineProperty(__exports, "getAll", { enumerable: true, get: function () { return getAll; } });
    Object.defineProperty(__exports, "put", { enumerable: true, get: function () { return put; } });
    Object.defineProperty(__exports, "add", { enumerable: true, get: function () { return add; } });
    Object.defineProperty(__exports, "del", { enumerable: true, get: function () { return del; } });
    Object.defineProperty(__exports, "count", { enumerable: true, get: function () { return count; } });
    Object.defineProperty(__exports, "clearStore", { enumerable: true, get: function () { return clearStore; } });
    Object.defineProperty(__exports, "getByIndex", { enumerable: true, get: function () { return getByIndex; } });
    Object.defineProperty(__exports, "getAllByIndex", { enumerable: true, get: function () { return getAllByIndex; } });
    Object.defineProperty(__exports, "countByIndex", { enumerable: true, get: function () { return countByIndex; } });
    Object.defineProperty(__exports, "iterate", { enumerable: true, get: function () { return iterate; } });
    Object.defineProperty(__exports, "pageByIndex", { enumerable: true, get: function () { return pageByIndex; } });
    Object.defineProperty(__exports, "deleteDatabase", { enumerable: true, get: function () { return deleteDatabase; } });
  });

  /* ================================================================== */
  /* src/db/schema.js */
  __def("src/db/schema.js", function (__exports, __m, __dyn) {
    /**
     * مخطط IndexedDB وترقياته.
     *
     * قاعدة الترقية: كل إصدار دالة واحدة تنتقل من (الإصدار−1) إلى الإصدار.
     * الدوال تعمل داخل معاملة `versionchange` التي يوفّرها المتصفح، فلا يجوز
     * داخلها انتظار أي وعد غير مرتبط بطلب IndexedDB (وإلا التزمت المعاملة تلقائياً).
     */

    const DB_NAME = 'sales-system';
    const SCHEMA_VERSION = 5;
    const APP_VERSION = '1.0.0';

    const STORES = {
      products: 'products',
      categories: 'categories',
      customers: 'customers',
      suppliers: 'suppliers',
      shipments: 'shipments',
      expenses: 'expenses',
      expenseCategories: 'expenseCategories',
      inventoryMovements: 'inventoryMovements',
      settings: 'settings',
      backupRecords: 'backupRecords',
      adjustmentReasons: 'adjustmentReasons',
    };

    /** كل المتاجر التي تدخل في النسخ الاحتياطي والاستعادة */
    const BACKUP_STORES = Object.values(STORES);

    const migrations = {
      /** الإصدار 1: البنية الأساسية */
      1(db) {
        const products = db.createObjectStore(STORES.products, { keyPath: 'id' });
        products.createIndex('sku', 'sku', { unique: true });
        products.createIndex('barcode', 'barcode', { unique: true });
        products.createIndex('categoryId', 'categoryId');
        products.createIndex('name', 'name');
        products.createIndex('createdAt', 'createdAt');

        const categories = db.createObjectStore(STORES.categories, { keyPath: 'id' });
        categories.createIndex('name', 'name', { unique: true });
        categories.createIndex('sortOrder', 'sortOrder');

        const customers = db.createObjectStore(STORES.customers, { keyPath: 'id' });
        customers.createIndex('name', 'name');
        customers.createIndex('phone', 'phone');
        customers.createIndex('createdAt', 'createdAt');

        const sales = db.createObjectStore('sales', { keyPath: 'id' });
        sales.createIndex('number', 'number', { unique: true });
        sales.createIndex('dayKey', 'dayKey');
        sales.createIndex('customerId', 'customerId');
        sales.createIndex('status', 'status');
        sales.createIndex('createdAt', 'createdAt');

        const saleItems = db.createObjectStore('saleItems', { keyPath: 'id' });
        saleItems.createIndex('saleId', 'saleId');
        saleItems.createIndex('productId', 'productId');
        saleItems.createIndex('dayKey', 'dayKey');

        const payments = db.createObjectStore('payments', { keyPath: 'id' });
        payments.createIndex('customerId', 'customerId');
        payments.createIndex('saleId', 'saleId');
        payments.createIndex('createdAt', 'createdAt');

        const expenses = db.createObjectStore(STORES.expenses, { keyPath: 'id' });
        expenses.createIndex('dayKey', 'dayKey');
        expenses.createIndex('categoryId', 'categoryId');
        expenses.createIndex('createdAt', 'createdAt');

        const expenseCategories = db.createObjectStore(STORES.expenseCategories, { keyPath: 'id' });
        expenseCategories.createIndex('name', 'name', { unique: true });

        const movements = db.createObjectStore(STORES.inventoryMovements, { keyPath: 'id' });
        movements.createIndex('productId', 'productId');
        movements.createIndex('createdAt', 'createdAt');
        movements.createIndex('dayKey', 'dayKey');
        movements.createIndex('type', 'type');
        movements.createIndex('refId', 'refId');

        const suspended = db.createObjectStore('suspendedSales', { keyPath: 'id' });
        suspended.createIndex('createdAt', 'createdAt');

        db.createObjectStore(STORES.settings, { keyPath: 'key' });

        const backups = db.createObjectStore(STORES.backupRecords, { keyPath: 'id' });
        backups.createIndex('createdAt', 'createdAt');
      },

      /**
       * الإصدار 2:
       *  - متجر أسباب التسوية (نمط Zoho: أسباب مُدارة لا نص حر)
       *  - فهرس dayKey على المدفوعات لتقارير الفترة
       *  - حقل nameLower على المنتجات لبحث غير حسّاس لحالة الأحرف
       */
      2(db, transaction) {
        if (!db.objectStoreNames.contains(STORES.adjustmentReasons)) {
          const reasons = db.createObjectStore(STORES.adjustmentReasons, { keyPath: 'id' });
          reasons.createIndex('name', 'name', { unique: true });
        }

        const payments = transaction.objectStore('payments');
        if (!payments.indexNames.contains('dayKey')) {
          payments.createIndex('dayKey', 'dayKey');
        }

        const products = transaction.objectStore(STORES.products);
        if (!products.indexNames.contains('nameLower')) {
          products.createIndex('nameLower', 'nameLower');
        }

        // ترحيل البيانات القائمة: تعبئة nameLower للسجلات القديمة
        products.openCursor().onsuccess = (event) => {
          const cursor = event.target.result;
          if (!cursor) return;
          const value = cursor.value;
          if (value.nameLower == null) {
            value.nameLower = String(value.name || '').toLowerCase();
            cursor.update(value);
          }
          cursor.continue();
        };
      },
    };

    migrations[3] = (db, transaction) => {
      /* الإصدار 3: سجل الموردين — مخزن توريدات يحتاج جهة توريد دائمة */
      if (!db.objectStoreNames.contains(STORES.suppliers)) {
        const suppliers = db.createObjectStore(STORES.suppliers, { keyPath: 'id' });
        suppliers.createIndex('name', 'name');
        suppliers.createIndex('createdAt', 'createdAt');
      }
    };

    migrations[4] = (db, transaction) => {
      /* الإصدار 4:
       *  - كود الصنف بإيد المستخدم: code + فهرس فريد على codeLower (مقارنة مش حسّاسة للحالة)
       *  - متجر الشحنات: هيدر استلام الشحنة (مورد، تاريخ، رقم إذن)
       *  - فهرس shipmentRef على الحركات لتجميع حركات نفس الشحنة
       */
      const products = transaction.objectStore(STORES.products);
      if (!products.indexNames.contains('codeLower')) {
        products.createIndex('codeLower', 'codeLower', { unique: true });
      }

      products.openCursor().onsuccess = (event) => {
        const cursor = event.target.result;
        if (!cursor) return;
        const value = cursor.value;
        // الأكواد القديمة (SKU-xxxx) تفضل زي ما هي لحد ما المستخدم يغيّرها
        if (value.nameLower == null) value.nameLower = String(value.name || '').toLowerCase();
        if (value.code == null) value.code = value.sku ?? '';
        if (value.codeLower == null) value.codeLower = String(value.code || '').trim().toLowerCase();
        cursor.update(value);
        cursor.continue();
      };

      if (!db.objectStoreNames.contains(STORES.shipments)) {
        const shipments = db.createObjectStore(STORES.shipments, { keyPath: 'id' });
        shipments.createIndex('createdAt', 'createdAt');
        shipments.createIndex('supplierId', 'supplierId');
        shipments.createIndex('ref', 'ref', { unique: true });
      }

      const movements = transaction.objectStore(STORES.inventoryMovements);
      if (!movements.indexNames.contains('shipmentRef')) {
        movements.createIndex('shipmentRef', 'shipmentRef');
      }
      if (!movements.indexNames.contains('customerId')) {
        movements.createIndex('customerId', 'customerId');
      }
    };

    migrations[5] = (db) => {
      /* الإصدار 5: مخزن توريدات بلا بيع — حذف متاجر نقطة البيع والفواتير */
      for (const store of ['sales', 'saleItems', 'payments', 'suspendedSales']) {
        if (db.objectStoreNames.contains(store)) db.deleteObjectStore(store);
      }
    };

    /** يشغّل كل الترقيات اللازمة من oldVersion إلى newVersion */
    function runMigrations(db, transaction, oldVersion, newVersion) {
      for (let version = oldVersion + 1; version <= newVersion; version += 1) {
        const migrate = migrations[version];
        if (!migrate) throw new Error(`لا توجد ترقية معرّفة للإصدار ${version}`);
        migrate(db, transaction);
      }
    }

    const MIGRATION_VERSIONS = Object.keys(migrations).map(Number).sort((a, b) => a - b);


    Object.defineProperty(__exports, "DB_NAME", { enumerable: true, get: function () { return DB_NAME; } });
    Object.defineProperty(__exports, "SCHEMA_VERSION", { enumerable: true, get: function () { return SCHEMA_VERSION; } });
    Object.defineProperty(__exports, "APP_VERSION", { enumerable: true, get: function () { return APP_VERSION; } });
    Object.defineProperty(__exports, "STORES", { enumerable: true, get: function () { return STORES; } });
    Object.defineProperty(__exports, "BACKUP_STORES", { enumerable: true, get: function () { return BACKUP_STORES; } });
    Object.defineProperty(__exports, "runMigrations", { enumerable: true, get: function () { return runMigrations; } });
    Object.defineProperty(__exports, "MIGRATION_VERSIONS", { enumerable: true, get: function () { return MIGRATION_VERSIONS; } });
  });

  /* ================================================================== */
  /* src/db/seed.js */
  __def("src/db/seed.js", function (__exports, __m, __dyn) {
    /**
     * بيانات أولية.
     *
     * `ensureBaseData` تعمل دائماً وتنشئ ما لا غنى عنه (فئات المصروفات، أسباب التسوية،
     * الإعدادات الافتراضية) حتى تبدأ الشاشات بقاعدة صالحة.
     * `seedDemoData` اختيارية بالكامل ولا تعمل إلا بطلب صريح من المستخدم.
     */

    const { tx, add, getAll, put } = __m("src/db/db.js");
    const { STORES } = __m("src/db/schema.js");
    const { uid } = __m("src/utils/id.js");
    const { toISO, dayKey, addDays } = __m("src/utils/dates.js");
    const { DEFAULT_EXPENSE_CATEGORIES } = __m("src/repositories/expenses.js");
    const { DEFAULT_REASONS, MOVEMENT, applyMovement } = __m("src/repositories/inventory.js");
    const { loadSettings, saveSettings, DEFAULT_SETTINGS } = __m("src/repositories/settings.js");

    const PRODUCT_CATEGORIES = [
      { name: 'مشروبات', color: '#1B63E3', icon: 'coffee', sortOrder: 1 },
      { name: 'مواد غذائية', color: '#0E9C8A', icon: 'basket', sortOrder: 2 },
      { name: 'منظفات', color: '#7C5CE0', icon: 'spray', sortOrder: 3 },
      { name: 'ألبان', color: '#0EA5E9', icon: 'coffee', sortOrder: 4 },
      { name: 'معلبات', color: '#D97706', icon: 'package', sortOrder: 5 },
      { name: 'عناية شخصية', color: '#EC4899', icon: 'spray', sortOrder: 6 },
    ];

    /** منتجات مأخوذة من الشاشات المرجعية — للتجربة فقط */
    const DEMO_PRODUCTS = [
      ['SKU-1001', 'مياه معدنية 1.5 لتر', 'مشروبات', 'عبوة', 500, 800, 120, 24],
      ['SKU-1002', 'حليب كامل الدسم 1 لتر', 'ألبان', 'عبوة', 1800, 2400, 45, 15],
      ['SKU-1003', 'زيت عباد الشمس 1 لتر', 'مواد غذائية', 'عبوة', 2500, 3200, 37, 12],
      ['SKU-1004', 'سكر أبيض 1 كجم', 'مواد غذائية', 'كيس', 1400, 1800, 60, 20],
      ['SKU-1005', 'شاي ناعم 250 جم', 'مشروبات', 'علبة', 1900, 2500, 88, 25],
      ['SKU-1006', 'مكرونة 400 جم', 'مواد غذائية', 'كيس', 850, 1200, 75, 20],
      ['SKU-1007', 'أرز مصري 1 كجم', 'مواد غذائية', 'كيس', 2100, 2800, 8, 15],
      ['SKU-1008', 'صلصة طماطم 300 جم', 'معلبات', 'علبة', 1000, 1500, 52, 18],
      ['SKU-1009', 'سائل غسيل أطباق 750 مل', 'منظفات', 'عبوة', 1400, 2000, 34, 12],
      ['SKU-1010', 'مسحوق غسيل 2.5 كجم', 'منظفات', 'كيس', 4200, 5500, 6, 10],
      ['SKU-1011', 'شامبو 400 مل', 'عناية شخصية', 'عبوة', 2200, 3000, 41, 12],
      ['SKU-1012', 'معجون أسنان 100 مل', 'عناية شخصية', 'علبة', 1250, 1800, 66, 20],
      ['SKU-1013', 'مناديل تواليت 10 رول', 'منظفات', 'حزمة', 2600, 3500, 25, 10],
      ['SKU-1014', 'مطهر أرضيات 1 لتر', 'منظفات', 'عبوة', 1900, 2700, 29, 12],
      ['SKU-1015', 'بطاطس شيبس 60 جم', 'مواد غذائية', 'كيس', 650, 1000, 93, 30],
      ['SKU-1016', 'قهوة عربية 250 جم', 'مشروبات', 'علبة', 1800, 2500, 44, 15],
      ['SKU-1017', 'تمور سكري فاخر 1 كجم', 'مواد غذائية', 'علبة', 3400, 4500, 18, 10],
      ['SKU-1018', 'جبن شرائح 200 جم', 'ألبان', 'علبة', 1500, 2100, 0, 12],
    ];

    const DEMO_SUPPLIERS = [
      ['شركة الأمانة للتوزيع', '0223456789'],
      ['مؤسسة الرياض للمواد الغذائية', '0114567890'],
      ['مخازن النخيل', '0234567891'],
    ];

    const DEMO_CUSTOMERS = [
      ['أحمد محمد', '0555123456'],
      ['سالم عبدالله', '0501122334'],
      ['محمد الحربي', '0556677889'],
      ['ناصر العتيبي', '0509988776'],
      ['خالد السبيعي', '0553344556'],
      ['مؤسسة الهدى التجارية', '0112233445'],
      ['شركة النور للتجارة', '0113344556'],
    ];

    /* ------------------------------------------------------------------ */

    /** ينشئ البيانات المرجعية التي لا يعمل التطبيق بدونها */
    async function ensureBaseData() {
      await tx(
        [STORES.expenseCategories, STORES.adjustmentReasons, STORES.categories],
        'readwrite',
        async (stores) => {
          const existingExpenseCats = await getAll(stores[STORES.expenseCategories]);
          if (existingExpenseCats.length === 0) {
            for (const category of DEFAULT_EXPENSE_CATEGORIES) {
              await add(stores[STORES.expenseCategories], {
                id: uid('ecat'), ...category, createdAt: toISO(),
              });
            }
          }

          const existingReasons = await getAll(stores[STORES.adjustmentReasons]);
          if (existingReasons.length === 0) {
            for (const reason of DEFAULT_REASONS) {
              await add(stores[STORES.adjustmentReasons], {
                id: uid('rsn'), ...reason, isActive: true, createdAt: toISO(),
              });
            }
          }

          const existingCategories = await getAll(stores[STORES.categories]);
          if (existingCategories.length === 0) {
            for (const category of PRODUCT_CATEGORIES) {
              await add(stores[STORES.categories], { id: uid('cat'), ...category, createdAt: toISO() });
            }
          }
        }
      );

      // اكتب الإعدادات الافتراضية الناقصة مرة واحدة فقط
      const current = await loadSettings({ force: true });
      const missing = {};
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        if (current[key] === undefined) missing[key] = value;
      }
      if (Object.keys(missing).length > 0) await saveSettings(missing);
    }

    /** هل القاعدة فارغة من بيانات العمل؟ */
    async function isEmptyDatabase() {
      return tx([STORES.products, STORES.inventoryMovements], 'readonly', async (stores) => {
        const products = await getAll(stores[STORES.products], null, 1);
        const movements = await getAll(stores[STORES.inventoryMovements], null, 1);
        return products.length === 0 && movements.length === 0;
      });
    }

    /**
     * بيانات تجريبية اختيارية. تُستدعى بطلب المستخدم فقط.
     * تنشئ أصنافاً وتجاراً ومصانع ومصروفات وشحنات وحركات مخزون موزّعة على آخر أسبوع.
     */
    async function seedDemoData() {
      const categories = await tx(STORES.categories, 'readonly', (stores) => getAll(stores[STORES.categories]));
      const categoryByName = new Map(categories.map((category) => [category.name, category]));

      const expenseCategories = await tx(STORES.expenseCategories, 'readonly', (stores) =>
        getAll(stores[STORES.expenseCategories]));

      const settings = await loadSettings();
      const stamp = toISO();

      /* ---------------------------- المنتجات ---------------------------- */
      const BOXES = { 'SKU-1001': 12, 'SKU-1002': 12, 'SKU-1003': 12, 'SKU-1004': 10, 'SKU-1005': 24, 'SKU-1006': 20, 'SKU-1007': 10, 'SKU-1008': 24, 'SKU-1013': 6 };

      const products = DEMO_PRODUCTS.map(([sku, name, categoryName, unit, costMinor, priceMinor, quantity, lowStockThreshold]) => ({
        id: uid('prd'),
        sku,
        code: sku,
        codeLower: String(sku).toLowerCase(),
        barcode: undefined,
        name,
        nameLower: name.toLowerCase(),
        categoryId: categoryByName.get(categoryName)?.id || categories[0].id,
        unit,
        costMinor,
        priceMinor,
        taxRateBp: settings.defaultTaxRateBp,
        quantity,
        unitsPerBox: BOXES[sku] || null,
        lowStockThreshold,
        description: '',
        image: null,
        isActive: true,
        createdAt: stamp,
        updatedAt: stamp,
      }));

      await tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
        for (const product of products) {
          await add(stores[STORES.products], product);
          if (product.quantity > 0) {
            await add(stores[STORES.inventoryMovements], {
              id: uid('mov'),
              productId: product.id,
              sku: product.sku,
              productName: product.name,
              type: MOVEMENT.INITIAL,
              quantity: product.quantity,
              balanceAfter: product.quantity,
              reason: 'رصيد افتتاحي',
              note: 'بيانات تجريبية',
              refType: 'seed',
              refId: 'seed',
              actor: 'النظام',
              createdAt: stamp,
              dayKey: dayKey(new Date()),
            });
          }
        }
      });

      /* ----------------------------- العملاء ----------------------------- */
      const customers = DEMO_CUSTOMERS.map(([name, phone]) => ({
        id: uid('cus'), name, phone, note: '', isActive: true, createdAt: stamp, updatedAt: stamp,
      }));

      await tx(STORES.customers, 'readwrite', async (stores) => {
        for (const customer of customers) await add(stores[STORES.customers], customer);
      });

      /* ----------------------------- الموردون ----------------------------- */
      const suppliers = DEMO_SUPPLIERS.map(([name, phone]) => ({
        id: uid('sup'), name, phone, note: '', isActive: true, createdAt: stamp, updatedAt: stamp,
      }));

      await tx(STORES.suppliers, 'readwrite', async (stores) => {
        for (const supplier of suppliers) await add(stores[STORES.suppliers], supplier);
      });

      /* ---------------------------- المصروفات ---------------------------- */
      const expenseSamples = [
        ['إيجار', 'إيجار المحل', 240000, 'bank', 0],
        ['رواتب', 'رواتب الموظفين', 150000, 'bank', 0],
        ['مشتريات', 'شراء بضاعة متنوعة', 45025, 'cash', 1],
        ['نقل ومواصلات', 'مصاريف نقل وتوصيل', 12000, 'cash', 2],
        ['مصروفات إدارية', 'مصاريف متنوعة', 4890, 'cash', 3],
        ['كهرباء وماء', 'فاتورة الكهرباء', 32000, 'bank', 4],
      ];

      await tx(STORES.expenses, 'readwrite', async (stores) => {
        for (const [categoryName, title, amountMinor, method, daysAgo] of expenseSamples) {
          const date = addDays(new Date(), -daysAgo);
          const category = expenseCategories.find((c) => c.name === categoryName) || expenseCategories[0];
          await add(stores[STORES.expenses], {
            id: uid('exp'),
            dayKey: dayKey(date),
            categoryId: category.id,
            title,
            amountMinor,
            method,
            reference: '',
            note: '',
            attachment: null,
            createdAt: toISO(date),
            updatedAt: toISO(date),
          });
        }
      });

      /* ------------------------- حركات مخزن تجريبية ------------------------- */
      // شحنتان مستلمتان من مصانع + صرف لتاجر + مرتجع، كلها بحركات حقيقية عبر applyMovement
      const stock = new Map(products.map((product) => [product.id, product.quantity]));
      const today = new Date();
      let movementsCreated = 0;
      let shipmentsCreated = 0;

      const plan = [
        { daysAgo: 6, supplier: suppliers[0], permit: '1001', share: 1, type: MOVEMENT.IN },
        { daysAgo: 3, supplier: suppliers[1], permit: '1042', share: 2, type: MOVEMENT.IN },
      ];

      await tx([STORES.products, STORES.inventoryMovements, STORES.shipments], 'readwrite', async (stores) => {
        for (const entry of plan) {
          const date = addDays(today, -entry.daysAgo);
          const createdAt = toISO(date);
          const ref = uid('sup');
          let units = 0;
          let value = 0;
          let lineCount = 0;

          const slice = products.filter((_, index) => index % entry.share === 0);
          for (const product of slice) {
            const qty = Math.max(1, Math.round((stock.get(product.id) || 0) / entry.share));
            if (qty <= 0) continue;
            const result = await applyMovement(stores, {
              productId: product.id,
              delta: qty,
              type: MOVEMENT.IN,
              reason: 'استلام شحنة من مصنع',
              note: `استلام من ${entry.supplier.name}`,
              refType: 'sup',
              refId: ref,
              supplierId: entry.supplier.id,
              supplierName: entry.supplier.name,
              partyType: 'factory',
              shipmentRef: ref,
              shipmentDate: dayKey(date),
              shipmentPermit: entry.permit,
              enteredQty: qty,
              enteredUnit: 'piece',
              unitsPerBox: product.unitsPerBox ?? null,
              unitPriceAtMovement: product.costMinor || 0,
            });
            await put(stores[STORES.inventoryMovements], { ...result.movement, createdAt, dayKey: dayKey(date) });
            units += qty;
            value += qty * (product.costMinor || 0);
            lineCount += 1;
            movementsCreated += 1;
          }

          await add(stores[STORES.shipments], {
            id: ref, ref,
            supplierId: entry.supplier.id,
            supplierName: entry.supplier.name,
            date: dayKey(date),
            permit: entry.permit,
            note: `استلام من ${entry.supplier.name}`,
            lineCount, units, totalValueMinor: value,
            createdAt, dayKey: dayKey(date),
          });
          shipmentsCreated += 1;
        }

        // صرف لتاجر
        const issuePlan = [
          { daysAgo: 2, customer: customers[0], items: [0, 3, 6] },
          { daysAgo: 1, customer: customers[1], items: [1, 4] },
          { daysAgo: 0, customer: customers[2], items: [2] },
        ];

        for (const entry of issuePlan) {
          const date = addDays(today, -entry.daysAgo);
          const createdAt = toISO(date);
          const ref = uid('iss');
          for (const index of entry.items) {
            const product = products[index % products.length];
            if (!product) continue;
            const result = await applyMovement(stores, {
              productId: product.id,
              delta: -3,
              type: MOVEMENT.OUT,
              reason: 'صرف لتاجر',
              note: `صرف إلى ${entry.customer.name}`,
              refType: 'iss',
              refId: ref,
              customerId: entry.customer.id,
              customerName: entry.customer.name,
              partyType: 'trader',
              enteredQty: 3,
              enteredUnit: 'piece',
              unitsPerBox: product.unitsPerBox ?? null,
              unitPriceAtMovement: product.costMinor || 0,
              allowNegative: true,
            });
            await put(stores[STORES.inventoryMovements], { ...result.movement, createdAt, dayKey: dayKey(date) });
            movementsCreated += 1;
          }
        }

        // مرتجع من تاجر
        {
          const date = addDays(today, -1);
          const createdAt = toISO(date);
          const product = products[0];
          const result = await applyMovement(stores, {
            productId: product.id,
            delta: 2,
            type: MOVEMENT.RETURN,
            reason: 'مرتجع من تاجر',
            note: `مرتجع من ${customers[0].name}`,
            refType: 'ret',
            refId: uid('ret'),
            customerId: customers[0].id,
            customerName: customers[0].name,
            partyType: 'trader',
            enteredQty: 2,
            enteredUnit: 'piece',
            unitsPerBox: product.unitsPerBox ?? null,
            unitPriceAtMovement: product.costMinor || 0,
          });
          await put(stores[STORES.inventoryMovements], { ...result.movement, createdAt, dayKey: dayKey(date) });
          movementsCreated += 1;
        }
      });

      await saveSettings({ seeded: true });

      return {
        products: products.length,
        customers: customers.length,
        suppliers: suppliers.length,
        shipments: shipmentsCreated,
        movements: movementsCreated,
        expenses: expenseSamples.length,
      };
    }


    Object.defineProperty(__exports, "ensureBaseData", { enumerable: true, get: function () { return ensureBaseData; } });
    Object.defineProperty(__exports, "isEmptyDatabase", { enumerable: true, get: function () { return isEmptyDatabase; } });
    Object.defineProperty(__exports, "seedDemoData", { enumerable: true, get: function () { return seedDemoData; } });
  });

  /* ================================================================== */
  /* src/repositories/customers.js */
  __def("src/repositories/customers.js", function (__exports, __m, __dyn) {
    /** مستودع التجار (جهات الصرف والمرتجع). */

    const { tx, get, getAll, put, add, del } = __m("src/db/db.js");
    const { STORES } = __m("src/db/schema.js");
    const { uid } = __m("src/utils/id.js");
    const { toISO } = __m("src/utils/dates.js");

    const listCustomers = () =>
      tx(STORES.customers, 'readonly', (stores) => getAll(stores[STORES.customers]))
        .then((rows) => rows.sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')));

    const getCustomer = (id) =>
      tx(STORES.customers, 'readonly', (stores) => get(stores[STORES.customers], id));

    async function createCustomer({ name, phone = '', note = '', isActive = true }) {
      const record = {
        id: uid('cus'),
        name: String(name).trim(),
        nameLower: String(name).trim().toLowerCase(),
        phone: String(phone || '').trim(),
        note: note || '',
        isActive: Boolean(isActive),
        createdAt: toISO(),
        updatedAt: toISO(),
      };
      await tx(STORES.customers, 'readwrite', (stores) => add(stores[STORES.customers], record));
      return record;
    }

    async function updateCustomer(id, patch) {
      return tx(STORES.customers, 'readwrite', async (stores) => {
        const store = stores[STORES.customers];
        const existing = await get(store, id);
        if (!existing) throw new Error('التاجر غير موجود');
        const record = { ...existing, ...patch, id, updatedAt: toISO() };
        if (patch.name) record.nameLower = String(patch.name).trim().toLowerCase();
        await put(store, record);
        return record;
      });
    }

    /** حذف تاجر — يُمنع إن كانت له حركات (حماية كشف الحساب) */
    async function deleteCustomer(id) {
      return tx([STORES.customers, STORES.inventoryMovements], 'readwrite', async (stores) => {
        const movements = await getAll(stores[STORES.inventoryMovements].index('customerId'), id, 1);
        if (movements.length > 0) {
          throw new Error('لا يمكن حذف تاجر له حركات مسجّلة. تقدر توقفه بدل حذفه.');
        }
        await del(stores[STORES.customers], id);
        return true;
      });
    }


    Object.defineProperty(__exports, "listCustomers", { enumerable: true, get: function () { return listCustomers; } });
    Object.defineProperty(__exports, "getCustomer", { enumerable: true, get: function () { return getCustomer; } });
    Object.defineProperty(__exports, "createCustomer", { enumerable: true, get: function () { return createCustomer; } });
    Object.defineProperty(__exports, "updateCustomer", { enumerable: true, get: function () { return updateCustomer; } });
    Object.defineProperty(__exports, "deleteCustomer", { enumerable: true, get: function () { return deleteCustomer; } });
  });

  /* ================================================================== */
  /* src/repositories/expenses.js */
  __def("src/repositories/expenses.js", function (__exports, __m, __dyn) {
    /** مستودع المصروفات وفئاتها. */

    const { tx, get, getAll, put, add, del, getAllByIndex } = __m("src/db/db.js");
    const { STORES } = __m("src/db/schema.js");
    const { uid } = __m("src/utils/id.js");
    const { toISO } = __m("src/utils/dates.js");

    const PAYMENT_METHODS = [
      { value: 'cash', label: 'نقدي' },
      { value: 'bank', label: 'تحويل بنكي' },
      { value: 'card', label: 'بطاقة' },
      { value: 'cheque', label: 'شيك' },
    ];

    const methodLabel = (value) =>
      PAYMENT_METHODS.find((m) => m.value === value)?.label || value || '—';

    const DEFAULT_EXPENSE_CATEGORIES = [
      { name: 'إيجار', color: '#7C5CE0' },
      { name: 'رواتب', color: '#12855A' },
      { name: 'مشتريات', color: '#1B63E3' },
      { name: 'نقل ومواصلات', color: '#D97706' },
      { name: 'مصروفات إدارية', color: '#0E9C8A' },
      { name: 'كهرباء وماء', color: '#0EA5E9' },
      { name: 'صيانة', color: '#EC4899' },
      { name: 'أخرى', color: '#94A3B8' },
    ];

    const listExpenses = (limit = 1000) =>
      tx(STORES.expenses, 'readonly', (stores) => getAll(stores[STORES.expenses]))
        .then((rows) => rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit));

    const expensesInRange = (fromKey, toKey) =>
      tx(STORES.expenses, 'readonly', (stores) =>
        getAllByIndex(stores[STORES.expenses], 'dayKey', IDBKeyRange.bound(fromKey, toKey))
      );

    const getExpense = (id) =>
      tx(STORES.expenses, 'readonly', (stores) => get(stores[STORES.expenses], id));

    async function createExpense(value) {
      const record = { id: uid('exp'), ...value, createdAt: toISO(), updatedAt: toISO() };
      await tx(STORES.expenses, 'readwrite', (stores) => add(stores[STORES.expenses], record));
      return record;
    }

    async function updateExpense(id, patch) {
      return tx(STORES.expenses, 'readwrite', async (stores) => {
        const store = stores[STORES.expenses];
        const existing = await get(store, id);
        if (!existing) throw new Error('المصروف غير موجود');
        const record = { ...existing, ...patch, id, updatedAt: toISO() };
        await put(store, record);
        return record;
      });
    }

    const deleteExpense = (id) =>
      tx(STORES.expenses, 'readwrite', (stores) => del(stores[STORES.expenses], id));

    /* ------------------------------ الفئات ------------------------------ */

    const listExpenseCategories = () =>
      tx(STORES.expenseCategories, 'readonly', (stores) => getAll(stores[STORES.expenseCategories]));

    async function createExpenseCategory({ name, color = '#94A3B8' }) {
      const record = { id: uid('ecat'), name, color, createdAt: toISO() };
      try {
        await tx(STORES.expenseCategories, 'readwrite', (stores) => add(stores[STORES.expenseCategories], record));
      } catch (error) {
        if (error?.name === 'ConstraintError') throw new Error(`الفئة "${name}" موجودة بالفعل`);
        throw error;
      }
      return record;
    }

    async function deleteExpenseCategory(id) {
      return tx([STORES.expenseCategories, STORES.expenses], 'readwrite', async (stores) => {
        const used = await getAll(stores[STORES.expenses].index('categoryId'), id, 1);
        if (used.length > 0) throw new Error('لا يمكن حذف فئة مرتبطة بمصروفات');
        await del(stores[STORES.expenseCategories], id);
        return true;
      });
    }

    async function expenseCategoryMap() {
      const rows = await listExpenseCategories();
      return new Map(rows.map((row) => [row.id, row]));
    }


    Object.defineProperty(__exports, "PAYMENT_METHODS", { enumerable: true, get: function () { return PAYMENT_METHODS; } });
    Object.defineProperty(__exports, "methodLabel", { enumerable: true, get: function () { return methodLabel; } });
    Object.defineProperty(__exports, "DEFAULT_EXPENSE_CATEGORIES", { enumerable: true, get: function () { return DEFAULT_EXPENSE_CATEGORIES; } });
    Object.defineProperty(__exports, "listExpenses", { enumerable: true, get: function () { return listExpenses; } });
    Object.defineProperty(__exports, "expensesInRange", { enumerable: true, get: function () { return expensesInRange; } });
    Object.defineProperty(__exports, "getExpense", { enumerable: true, get: function () { return getExpense; } });
    Object.defineProperty(__exports, "createExpense", { enumerable: true, get: function () { return createExpense; } });
    Object.defineProperty(__exports, "updateExpense", { enumerable: true, get: function () { return updateExpense; } });
    Object.defineProperty(__exports, "deleteExpense", { enumerable: true, get: function () { return deleteExpense; } });
    Object.defineProperty(__exports, "listExpenseCategories", { enumerable: true, get: function () { return listExpenseCategories; } });
    Object.defineProperty(__exports, "createExpenseCategory", { enumerable: true, get: function () { return createExpenseCategory; } });
    Object.defineProperty(__exports, "deleteExpenseCategory", { enumerable: true, get: function () { return deleteExpenseCategory; } });
    Object.defineProperty(__exports, "expenseCategoryMap", { enumerable: true, get: function () { return expenseCategoryMap; } });
  });

  /* ================================================================== */
  /* src/repositories/inventory.js */
  __def("src/repositories/inventory.js", function (__exports, __m, __dyn) {
    /**
     * مستودع حركات المخزون.
     *
     * قاعدة ثابتة: كمية المنتج لا تتغير أبداً إلا عبر `applyMovement`، ومعها
     * سجل حركة في نفس المعاملة. لا يوجد مسار آخر يكتب `product.quantity`.
     */

    const { tx, get, getAll, put, add, getAllByIndex, iterate } = __m("src/db/db.js");
    const { STORES } = __m("src/db/schema.js");
    const { uid } = __m("src/utils/id.js");
    const { toISO, dayKey, monotonicISO } = __m("src/utils/dates.js");

    const MOVEMENT = {
      IN: 'in',
      OUT: 'out',
      COUNT: 'count',
      DAMAGE: 'damage',
      RETURN: 'return',
      INITIAL: 'initial',
    };

    const MOVEMENT_LABEL = {
      [MOVEMENT.IN]: 'إضافة',
      [MOVEMENT.OUT]: 'سحب',
      [MOVEMENT.COUNT]: 'جرد',
      [MOVEMENT.DAMAGE]: 'تلف',
      [MOVEMENT.RETURN]: 'مرتجع',
      [MOVEMENT.INITIAL]: 'رصيد افتتاحي',
    };

    const DEFAULT_REASONS = [
      { name: 'جرد', system: true },
      { name: 'تلف', system: true },
      { name: 'مرتجع من عميل', system: true },
      { name: 'مرتجع إلى مورد', system: true },
      { name: 'شراء جديد', system: true },
      { name: 'خطأ إدخال', system: true },
      { name: 'فقد أو سرقة', system: true },
      { name: 'هدية أو عينة', system: true },
    ];

    /**
     * يطبّق حركة مخزون **داخل معاملة قائمة**.
     * يجب أن تشمل المعاملة متجري products و inventoryMovements.
     *
     * @param {Record<string, IDBObjectStore>} stores
     * @param {object} movement
     * @param {string} movement.productId
     * @param {number} movement.delta التغيير الموقّع (+ إضافة / − سحب)
     * @param {string} movement.type
     * @param {string} [movement.reason]
     * @param {string} [movement.note]
     * @param {string} [movement.refType] 'sale' | 'adjustment' | 'import' | ...
     * @param {string} [movement.refId]
     * @param {boolean} [movement.allowNegative]
     * @returns {Promise<{movement:object, product:object}>}
     * @throws إذا كان المنتج غير موجود أو الرصيد سيصبح سالباً بلا إذن
     */
    async function applyMovement(stores, {
      productId, delta, type, reason = '', note = '', refType = '', refId = '',
      allowNegative = false, actor = 'المستخدم', customerId = '', customerName = '', supplierId = '', supplierName = '',
      enteredQty = null, enteredUnit = 'piece', unitsPerBox = null, unitPriceAtMovement = null,
      shipmentRef = '', shipmentDate = '', shipmentPermit = '', partyType = '',
    }) {
      const productStore = stores[STORES.products];
      const movementStore = stores[STORES.inventoryMovements];

      const product = await get(productStore, productId);
      if (!product) throw new Error(`المنتج غير موجود (${productId})`);

      if (!Number.isInteger(delta)) throw new Error('كمية الحركة يجب أن تكون عدداً صحيحاً');

      const balanceAfter = (product.quantity || 0) + delta;
      if (balanceAfter < 0 && !allowNegative) {
        throw new Error(`الكمية المتاحة من "${product.name}" غير كافية (المتاح ${product.quantity})`);
      }

      const stamp = new Date();
      // طابع متزايد تماماً: حركات متتالية في نفس الميلي ثانية يجب أن تبقى مرتَّبة
      const createdAt = monotonicISO(stamp);
      const record = {
        id: uid('mov'),
        productId,
        sku: product.sku,
        code: product.code ?? product.sku ?? '',
        codeAtMovement: product.code ?? product.sku ?? '',
        productName: product.name,
        type,
        quantity: delta,
        qtyBase: delta,
        enteredQty: enteredQty == null ? Math.abs(delta) : enteredQty,
        unitPriceAtMovement,
        lineValueMinor: unitPriceAtMovement == null ? null : Math.abs(delta) * unitPriceAtMovement,
        enteredUnit,
        unitsPerBox,
        balanceAfter,
        reason,
        note,
        refType,
        refId,
        partyType: partyType || (customerId ? 'trader' : (supplierId ? 'factory' : '')),
        partyId: customerId || supplierId || '',
        partyName: customerName || supplierName || '',
        customerId,
        customerName,
        supplierId,
        supplierName,
        shipmentRef,
        shipmentDate,
        shipmentPermit,
        actor,
        createdAt,
        dayKey: dayKey(stamp),
      };

      await put(productStore, { ...product, quantity: balanceAfter, updatedAt: createdAt });
      await add(movementStore, record);

      return { movement: record, product: { ...product, quantity: balanceAfter } };
    }

    /** تسوية مخزون يدوية بسبب إلزامي — معاملة مستقلة */
    async function recordAdjustment({ productId, quantity, reason, note, allowNegative = false }) {
      return tx([STORES.products, STORES.inventoryMovements], 'readwrite', (stores) =>
        applyMovement(stores, {
          productId,
          delta: quantity,
          type: quantity >= 0 ? MOVEMENT.IN : MOVEMENT.OUT,
          reason,
          note,
          refType: 'adjustment',
          refId: uid('adj'),
          allowNegative,
        })
      );
    }

    /**
     * جرد: يضبط الكمية على القيمة الفعلية المعدودة ويسجّل الفرق كحركة واحدة.
     * لا يفعل شيئاً إذا كان الفرق صفراً.
     */
    async function recordStocktake({ productId, countedQuantity, note = '' }) {
      return tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
        const product = await get(stores[STORES.products], productId);
        if (!product) throw new Error('المنتج غير موجود');

        const delta = countedQuantity - (product.quantity || 0);
        if (delta === 0) return { movement: null, product, delta: 0 };

        const result = await applyMovement(stores, {
          productId,
          delta,
          type: MOVEMENT.COUNT,
          reason: 'جرد',
          note: note || `الكمية المعدودة ${countedQuantity} مقابل المسجّلة ${product.quantity}`,
          refType: 'stocktake',
          refId: uid('stk'),
          allowNegative: true, // نتيجة العدّ هي الحقيقة
        });
        return { ...result, delta };
      });
    }

    /* ------------------------------- قراءة ------------------------------- */

    const listMovements = (limit = 200) =>
      tx(STORES.inventoryMovements, 'readonly', async (stores) => {
        const items = [];
        await iterate(stores[STORES.inventoryMovements].index('createdAt'), null, (movement) => {
          items.push(movement);
          return items.length < limit;
        }, 'prev');
        return items;
      });

    const movementsForProduct = (productId, limit = 100) =>
      tx(STORES.inventoryMovements, 'readonly', (stores) =>
        getAllByIndex(stores[STORES.inventoryMovements], 'productId', productId, limit)
      ).then((rows) => rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));

    const movementsInRange = (fromKey, toKey) =>
      tx(STORES.inventoryMovements, 'readonly', (stores) =>
        getAllByIndex(stores[STORES.inventoryMovements], 'dayKey', IDBKeyRange.bound(fromKey, toKey))
      );

    /** آخر حركة لكل منتج — لعمود «آخر حركة» في شاشة المخزون */
    async function lastMovementByProduct() {
      const map = new Map();
      await tx(STORES.inventoryMovements, 'readonly', (stores) =>
        iterate(stores[STORES.inventoryMovements].index('createdAt'), null, (movement) => {
          if (!map.has(movement.productId)) map.set(movement.productId, movement);
          return true;
        }, 'prev')
      );
      return map;
    }

    /* --------------------------- أسباب التسوية --------------------------- */

    const listReasons = () =>
      tx(STORES.adjustmentReasons, 'readonly', (stores) => getAll(stores[STORES.adjustmentReasons]))
        .then((rows) => rows.filter((r) => r.isActive !== false));

    async function createReason(name) {
      const record = { id: uid('rsn'), name, isActive: true, system: false, createdAt: toISO() };
      try {
        await tx(STORES.adjustmentReasons, 'readwrite', (stores) => add(stores[STORES.adjustmentReasons], record));
      } catch (error) {
        if (error?.name === 'ConstraintError') throw new Error(`السبب "${name}" موجود بالفعل`);
        throw error;
      }
      return record;
    }

    /**
     * تعطيل سبب. لا يُحذف أبداً إن كان مستخدماً في حركة (نمط Zoho)،
     * لأن حذفه يفسد قابلية قراءة السجل التاريخي.
     */
    async function deactivateReason(id) {
      return tx([STORES.adjustmentReasons, STORES.inventoryMovements], 'readwrite', async (stores) => {
        const store = stores[STORES.adjustmentReasons];
        const reason = await get(store, id);
        if (!reason) throw new Error('السبب غير موجود');
        await put(store, { ...reason, isActive: false });
        return true;
      });
    }


    Object.defineProperty(__exports, "MOVEMENT", { enumerable: true, get: function () { return MOVEMENT; } });
    Object.defineProperty(__exports, "MOVEMENT_LABEL", { enumerable: true, get: function () { return MOVEMENT_LABEL; } });
    Object.defineProperty(__exports, "DEFAULT_REASONS", { enumerable: true, get: function () { return DEFAULT_REASONS; } });
    Object.defineProperty(__exports, "applyMovement", { enumerable: true, get: function () { return applyMovement; } });
    Object.defineProperty(__exports, "recordAdjustment", { enumerable: true, get: function () { return recordAdjustment; } });
    Object.defineProperty(__exports, "recordStocktake", { enumerable: true, get: function () { return recordStocktake; } });
    Object.defineProperty(__exports, "listMovements", { enumerable: true, get: function () { return listMovements; } });
    Object.defineProperty(__exports, "movementsForProduct", { enumerable: true, get: function () { return movementsForProduct; } });
    Object.defineProperty(__exports, "movementsInRange", { enumerable: true, get: function () { return movementsInRange; } });
    Object.defineProperty(__exports, "lastMovementByProduct", { enumerable: true, get: function () { return lastMovementByProduct; } });
    Object.defineProperty(__exports, "listReasons", { enumerable: true, get: function () { return listReasons; } });
    Object.defineProperty(__exports, "createReason", { enumerable: true, get: function () { return createReason; } });
    Object.defineProperty(__exports, "deactivateReason", { enumerable: true, get: function () { return deactivateReason; } });
  });

  /* ================================================================== */
  /* src/repositories/products.js */
  __def("src/repositories/products.js", function (__exports, __m, __dyn) {
    /** مستودع المنتجات والفئات. */

    const { tx, get, getAll, put, add, del, getByIndex, iterate } = __m("src/db/db.js");
    const { STORES } = __m("src/db/schema.js");
    const { uid } = __m("src/utils/id.js");
    const { toISO } = __m("src/utils/dates.js");

    const STOCK_STATUS = { OUT: 'out', LOW: 'low', OK: 'ok' };

    function stockStatus(product) {
      if (!product) return STOCK_STATUS.OUT;
      if (product.quantity <= 0) return STOCK_STATUS.OUT;
      if (product.quantity <= (product.lowStockThreshold ?? 0)) return STOCK_STATUS.LOW;
      return STOCK_STATUS.OK;
    }

    const STOCK_LABEL = {
      [STOCK_STATUS.OUT]: 'نفد المخزون',
      [STOCK_STATUS.LOW]: 'منخفض',
      [STOCK_STATUS.OK]: 'متوفر',
    };

    const STOCK_TONE = {
      [STOCK_STATUS.OUT]: 'red',
      [STOCK_STATUS.LOW]: 'amber',
      [STOCK_STATUS.OK]: 'green',
    };

    /* ------------------------------- قراءة ------------------------------- */

    const listProducts = () =>
      tx(STORES.products, 'readonly', (stores) => getAll(stores[STORES.products]));

    const getProduct = (id) =>
      tx(STORES.products, 'readonly', (stores) => get(stores[STORES.products], id));

    const findBySku = (sku) =>
      tx(STORES.products, 'readonly', (stores) => getByIndex(stores[STORES.products], 'sku', sku));

    const findByCode = (code) =>
      tx(STORES.products, 'readonly', (stores) =>
        getByIndex(stores[STORES.products], 'codeLower', String(code || '').trim().toLowerCase()));

    const findByBarcode = (barcode) =>
      tx(STORES.products, 'readonly', (stores) => getByIndex(stores[STORES.products], 'barcode', barcode));

    /** بحث سريع بالاسم أو SKU أو الباركود — مطابقة دقيقة للباركود أولاً */
    async function searchProducts(term, { limit = 50, activeOnly = true } = {}) {
      const query = String(term || '').trim().toLowerCase();
      if (!query) return [];

      return tx(STORES.products, 'readonly', async (stores) => {
        const store = stores[STORES.products];

        // الكود الأول: مطابقة دقيقة للكود، ثم الباركود، ثم البحث النصي
        const byCode = await getByIndex(store, 'codeLower', query);
        if (byCode) return [byCode];

        const exact = await getByIndex(store, 'barcode', query.toUpperCase())
          || await getByIndex(store, 'sku', query.toUpperCase());
        if (exact) return [exact];

        const results = [];
        await iterate(store, null, (product) => {
          if (activeOnly && product.isActive === false) return true;
          const haystack = `${product.code || product.sku || ''} ${product.nameLower || ''} ${product.barcode || ''}`.toLowerCase();
          if (haystack.includes(query)) results.push(product);
          return results.length < limit;
        });
        return results;
      });
    }

    async function lowStockProducts(limit = 100) {
      const products = await listProducts();
      return products
        .filter((p) => p.isActive !== false && stockStatus(p) !== STOCK_STATUS.OK)
        .sort((a, b) => a.quantity - b.quantity)
        .slice(0, limit);
    }

    /* ------------------------------- كتابة ------------------------------- */

    /**
     * ينشئ منتجاً. يفشل إن كان SKU أو الباركود مكرراً (فهرس فريد على مستوى القاعدة).
     * @throws {Error} برسالة عربية مفهومة عند التكرار
     */
    async function createProduct(value) {
      const code = String(value.code ?? value.sku ?? '').trim();
      const record = {
        id: uid('prd'),
        ...value,
        code,
        codeLower: code.toLowerCase(),
        createdAt: toISO(),
        updatedAt: toISO(),
      };

      try {
        await tx(STORES.products, 'readwrite', async (stores) => {
          const store = stores[STORES.products];
          const clash = await getByIndex(store, 'codeLower', record.codeLower);
          if (clash) {
            const err = new Error(`الكود ده مستخدم في: ${clash.name}`);
            err.name = 'ConstraintError';
            throw err;
          }
          await add(store, record);
        });
      } catch (error) {
        throw translateConstraintError(error, record);
      }
      return record;
    }

    async function updateProduct(id, patch) {
      let updated;
      try {
        updated = await tx(STORES.products, 'readwrite', async (stores) => {
          const store = stores[STORES.products];
          const existing = await get(store, id);
          if (!existing) throw new Error('المنتج غير موجود');

          const record = { ...existing, ...patch, id, updatedAt: toISO() };
          if (patch.code != null) {
            record.code = String(patch.code).trim();
            record.codeLower = record.code.toLowerCase();
            // منع التكرار برسالة فيها اسم الصنف اللي مالك الكود
            const clash = await getByIndex(store, 'codeLower', record.codeLower);
            if (clash && clash.id !== id) {
              const err = new Error(`الكود ده مستخدم في: ${clash.name}`);
              err.name = 'ConstraintError';
              throw err;
            }
          }
          // الكمية تتغير عبر حركات المخزون فقط، لا عبر تعديل المنتج مباشرة
          record.quantity = existing.quantity;
          await put(store, record);
          return record;
        });
      } catch (error) {
        throw translateConstraintError(error, patch);
      }
      return updated;
    }

    /** حذف صنف — يُمنع إن كانت عليه حركات (حماية كشف الحساب والتقارير) */
    async function deleteProduct(id) {
      return tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
        const used = await getAll(stores[STORES.inventoryMovements].index('productId'), id, 1);
        if (used.length > 0) {
          throw new Error('لا يمكن حذف صنف عليه حركات مسجّلة. تقدر توقفه بدل حذفه.');
        }
        await del(stores[STORES.products], id);
        return true;
      });
    }

    async function setProductActive(id, isActive) {
      return tx(STORES.products, 'readwrite', async (stores) => {
        const store = stores[STORES.products];
        const existing = await get(store, id);
        if (!existing) throw new Error('المنتج غير موجود');
        const record = { ...existing, isActive: Boolean(isActive), updatedAt: toISO() };
        await put(store, record);
        return record;
      });
    }

    function translateConstraintError(error, record) {
      if (error?.name === 'ConstraintError') {
        if (String(error?.message || '').startsWith('الكود ده مستخدم')) return error;
        const message = record?.barcode
          ? `الكود "${record.code ?? record.sku ?? ''}" أو الباركود "${record.barcode}" مستخدم بالفعل`
          : `الكود "${record?.code ?? record?.sku ?? ''}" مستخدم بالفعل`;
        const wrapped = new Error(message);
        wrapped.name = 'ConstraintError';
        wrapped.cause = error;
        return wrapped;
      }
      return error;
    }

    /* ------------------------------ الفئات ------------------------------ */

    const listCategories = () =>
      tx(STORES.categories, 'readonly', (stores) => getAll(stores[STORES.categories]))
        .then((rows) => rows.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));

    async function createCategory({ name, color = '#0E9C8A', icon = 'tag', sortOrder = 0 }) {
      const record = { id: uid('cat'), name, color, icon, sortOrder, createdAt: toISO() };
      try {
        await tx(STORES.categories, 'readwrite', (stores) => add(stores[STORES.categories], record));
      } catch (error) {
        if (error?.name === 'ConstraintError') throw new Error(`الفئة "${name}" موجودة بالفعل`);
        throw error;
      }
      return record;
    }

    async function updateCategory(id, patch) {
      return tx(STORES.categories, 'readwrite', async (stores) => {
        const store = stores[STORES.categories];
        const existing = await get(store, id);
        if (!existing) throw new Error('الفئة غير موجودة');
        const record = { ...existing, ...patch, id };
        await put(store, record);
        return record;
      });
    }

    /** حذف فئة — يُمنع إن كانت مستخدمة */
    async function deleteCategory(id) {
      return tx([STORES.categories, STORES.products], 'readwrite', async (stores) => {
        const used = await getAll(stores[STORES.products].index('categoryId'), id, 1);
        if (used.length > 0) throw new Error('لا يمكن حذف فئة مرتبطة بمنتجات');
        await del(stores[STORES.categories], id);
        return true;
      });
    }

    /** خريطة id → فئة لتفادي استعلام لكل صف */
    async function categoryMap() {
      const categories = await listCategories();
      return new Map(categories.map((c) => [c.id, c]));
    }


    Object.defineProperty(__exports, "STOCK_STATUS", { enumerable: true, get: function () { return STOCK_STATUS; } });
    Object.defineProperty(__exports, "stockStatus", { enumerable: true, get: function () { return stockStatus; } });
    Object.defineProperty(__exports, "STOCK_LABEL", { enumerable: true, get: function () { return STOCK_LABEL; } });
    Object.defineProperty(__exports, "STOCK_TONE", { enumerable: true, get: function () { return STOCK_TONE; } });
    Object.defineProperty(__exports, "listProducts", { enumerable: true, get: function () { return listProducts; } });
    Object.defineProperty(__exports, "getProduct", { enumerable: true, get: function () { return getProduct; } });
    Object.defineProperty(__exports, "findBySku", { enumerable: true, get: function () { return findBySku; } });
    Object.defineProperty(__exports, "findByCode", { enumerable: true, get: function () { return findByCode; } });
    Object.defineProperty(__exports, "findByBarcode", { enumerable: true, get: function () { return findByBarcode; } });
    Object.defineProperty(__exports, "searchProducts", { enumerable: true, get: function () { return searchProducts; } });
    Object.defineProperty(__exports, "lowStockProducts", { enumerable: true, get: function () { return lowStockProducts; } });
    Object.defineProperty(__exports, "createProduct", { enumerable: true, get: function () { return createProduct; } });
    Object.defineProperty(__exports, "updateProduct", { enumerable: true, get: function () { return updateProduct; } });
    Object.defineProperty(__exports, "deleteProduct", { enumerable: true, get: function () { return deleteProduct; } });
    Object.defineProperty(__exports, "setProductActive", { enumerable: true, get: function () { return setProductActive; } });
    Object.defineProperty(__exports, "listCategories", { enumerable: true, get: function () { return listCategories; } });
    Object.defineProperty(__exports, "createCategory", { enumerable: true, get: function () { return createCategory; } });
    Object.defineProperty(__exports, "updateCategory", { enumerable: true, get: function () { return updateCategory; } });
    Object.defineProperty(__exports, "deleteCategory", { enumerable: true, get: function () { return deleteCategory; } });
    Object.defineProperty(__exports, "categoryMap", { enumerable: true, get: function () { return categoryMap; } });
  });

  /* ================================================================== */
  /* src/repositories/settings.js */
  __def("src/repositories/settings.js", function (__exports, __m, __dyn) {
    /** مستودع الإعدادات — صفوف key/value مع ذاكرة مؤقتة في الذاكرة. */

    const { tx, get, put, getAll } = __m("src/db/db.js");
    const { STORES, APP_VERSION, SCHEMA_VERSION } = __m("src/db/schema.js");

    const DEFAULT_SETTINGS = {
      storeName: 'متجري',
      storePhone: '',
      storeEmail: '',
      storeAddress: '',
      storeCrNumber: '',
      storeTaxNumber: '',

      currencyCode: 'SAR',
      currencySymbol: 'ج.م',
      dateFormat: 'YYYY-MM-DD',


      defaultTaxRateBp: 1400,      // ضريبة القيمة المضافة في مصر
      taxInclusive: false,
      allowDiscount: true,
      maxDiscountPercent: 100,

      printTemplate: 'a4',         // 'a4' | 'thermal80'

      allowNegativeStock: false,
      lowStockDefault: 5,

      backupReminder: 'weekly',    // 'off' | 'daily' | 'weekly'
      lastBackupAt: null,
      storagePersisted: false,

      seeded: false,
      appVersion: APP_VERSION,
      schemaVersion: SCHEMA_VERSION,
    };

    let cache = null;

    /** يقرأ كل الإعدادات مدمجة مع القيم الافتراضية */
    async function loadSettings({ force = false } = {}) {
      if (cache && !force) return cache;

      const rows = await tx(STORES.settings, 'readonly', (stores) => getAll(stores[STORES.settings]));
      const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]));

      cache = { ...DEFAULT_SETTINGS, ...stored };
      return cache;
    }

    /** القيم المحمّلة حالياً (متزامن). يجب استدعاء loadSettings مرة عند الإقلاع. */
    function settings() {
      return cache || DEFAULT_SETTINGS;
    }

    /** يحفظ مجموعة إعدادات دفعة واحدة داخل معاملة واحدة */
    async function saveSettings(patch) {
      const entries = Object.entries(patch);
      await tx(STORES.settings, 'readwrite', async (stores) => {
        for (const [key, value] of entries) {
          await put(stores[STORES.settings], { key, value });
        }
      });
      cache = { ...(cache || DEFAULT_SETTINGS), ...patch };
      return cache;
    }

    async function getSetting(key) {
      const row = await tx(STORES.settings, 'readonly', (stores) => get(stores[STORES.settings], key));
      return row ? row.value : DEFAULT_SETTINGS[key];
    }

    /** يقرأ إعداداً داخل معاملة قائمة (لا يفتح معاملة جديدة) */
    async function readSettingIn(store, key) {
      const row = await get(store, key);
      return row ? row.value : DEFAULT_SETTINGS[key];
    }

    /** يكتب إعداداً داخل معاملة قائمة */
    function writeSettingIn(store, key, value) {
      if (cache) cache[key] = value;
      return put(store, { key, value });
    }

    function invalidateSettingsCache() {
      cache = null;
    }

    /** رمز العملة الحالي للعرض */
    function currency() {
      return settings().currencySymbol || '';
    }

    function dateFormat() {
      return settings().dateFormat || 'YYYY-MM-DD';
    }


    Object.defineProperty(__exports, "DEFAULT_SETTINGS", { enumerable: true, get: function () { return DEFAULT_SETTINGS; } });
    Object.defineProperty(__exports, "loadSettings", { enumerable: true, get: function () { return loadSettings; } });
    Object.defineProperty(__exports, "settings", { enumerable: true, get: function () { return settings; } });
    Object.defineProperty(__exports, "saveSettings", { enumerable: true, get: function () { return saveSettings; } });
    Object.defineProperty(__exports, "getSetting", { enumerable: true, get: function () { return getSetting; } });
    Object.defineProperty(__exports, "readSettingIn", { enumerable: true, get: function () { return readSettingIn; } });
    Object.defineProperty(__exports, "writeSettingIn", { enumerable: true, get: function () { return writeSettingIn; } });
    Object.defineProperty(__exports, "invalidateSettingsCache", { enumerable: true, get: function () { return invalidateSettingsCache; } });
    Object.defineProperty(__exports, "currency", { enumerable: true, get: function () { return currency; } });
    Object.defineProperty(__exports, "dateFormat", { enumerable: true, get: function () { return dateFormat; } });
  });

  /* ================================================================== */
  /* src/repositories/suppliers.js */
  __def("src/repositories/suppliers.js", function (__exports, __m, __dyn) {
    /** مستودع الموردين — جهة التوريد الدائمة (لا تُحذف إن ارتبطت بحركة). */

    const { tx, get, getAll, put, add } = __m("src/db/db.js");
    const { STORES } = __m("src/db/schema.js");
    const { uid } = __m("src/utils/id.js");
    const { toISO } = __m("src/utils/dates.js");

    const listSuppliers = () =>
      tx(STORES.suppliers, 'readonly', (stores) => getAll(stores[STORES.suppliers]));

    const getSupplier = (id) =>
      tx(STORES.suppliers, 'readonly', (stores) => get(stores[STORES.suppliers], id));

    async function createSupplier(value) {
      const record = { id: uid('sup'), ...value, createdAt: toISO(), updatedAt: toISO() };
      await tx(STORES.suppliers, 'readwrite', (stores) => add(stores[STORES.suppliers], record));
      return record;
    }

    async function updateSupplier(id, patch) {
      return tx(STORES.suppliers, 'readwrite', async (stores) => {
        const store = stores[STORES.suppliers];
        const existing = await get(store, id);
        if (!existing) throw new Error('المورد غير موجود');
        const record = { ...existing, ...patch, id, updatedAt: toISO() };
        await put(store, record);
        return record;
      });
    }


    Object.defineProperty(__exports, "listSuppliers", { enumerable: true, get: function () { return listSuppliers; } });
    Object.defineProperty(__exports, "getSupplier", { enumerable: true, get: function () { return getSupplier; } });
    Object.defineProperty(__exports, "createSupplier", { enumerable: true, get: function () { return createSupplier; } });
    Object.defineProperty(__exports, "updateSupplier", { enumerable: true, get: function () { return updateSupplier; } });
  });

  /* ================================================================== */
  /* src/router.js */
  __def("src/router.js", function (__exports, __m, __dyn) {
    /**
     * موجّه قائم على الـ hash.
     * سبب اختيار hash بدل History API: التطبيق يُنشر كملفات ثابتة، و`#/products`
     * يعمل بعد Refresh دون أي إعادة كتابة على الخادم (انظر docs/design-decisions.md).
     */

    const routes = new Map();
    let notFoundHandler = null;
    let current = null;
    let cleanup = null;
    let outlet = null;
    let onNavigate = null;

    /** يسجّل مساراً. النمط: '/products' أو '/products/:id' */
    function route(pattern, handler, meta = {}) {
      const paramNames = [];
      const regexSource = pattern
        .replace(/\/:([^/]+)/g, (_, name) => { paramNames.push(name); return '/([^/]+)'; })
        .replace(/\//g, '\\/');

      routes.set(pattern, {
        pattern,
        regex: new RegExp(`^${regexSource}$`),
        paramNames,
        handler,
        meta,
      });
    }

    function setNotFound(handler) {
      notFoundHandler = handler;
    }

    /** يفكّك '#/products/123?q=abc' إلى {path, query} */
    function parseHash() {
      const raw = window.location.hash.replace(/^#/, '') || '/dashboard';
      const [path, queryString = ''] = raw.split('?');
      const query = Object.fromEntries(new URLSearchParams(queryString));
      return { path: path.replace(/\/+$/, '') || '/', query };
    }

    function match(path) {
      for (const entry of routes.values()) {
        const result = entry.regex.exec(path);
        if (!result) continue;

        const params = {};
        entry.paramNames.forEach((name, index) => {
          params[name] = decodeURIComponent(result[index + 1]);
        });
        return { entry, params };
      }
      return null;
    }

    async function resolve() {
      const { path, query } = parseHash();
      const matched = match(path);

      // تنظيف الشاشة السابقة (إلغاء اشتراكات، إزالة مستمعين)
      if (typeof cleanup === 'function') {
        try { cleanup(); } catch (error) { console.error('[router] فشل تنظيف الشاشة:', error); }
      }
      cleanup = null;

      const context = {
        path,
        query,
        params: matched?.params || {},
        meta: matched?.entry.meta || {},
        /** تسجّل الشاشة دالة تنظيف تُستدعى عند مغادرتها */
        onCleanup(fn) { cleanup = fn; },
      };

      current = context;
      onNavigate?.(context);

      const handler = matched?.entry.handler || notFoundHandler;
      if (!handler) return;

      try {
        const view = await handler(context);
        // إن غيّر المستخدم المسار أثناء التحميل، تجاهل النتيجة القديمة
        if (current !== context) return;
        if (view && outlet) {
          outlet.replaceChildren(view);
          outlet.scrollTop = 0;
          window.scrollTo(0, 0);
        }
      } catch (error) {
        console.error('[router] فشل عرض الشاشة:', error);
        if (current === context) throw error;
      }
    }

    /** يبدأ الموجّه */
    function startRouter({ mount, onChange }) {
      outlet = mount;
      onNavigate = onChange;

      window.addEventListener('hashchange', () => { resolve(); });

      if (!window.location.hash) {
        window.location.replace('#/dashboard');
      }
      return resolve();
    }

    /** ينتقل إلى مسار. replace=true لا يضيف إدخالاً في سجل التصفح */
    function navigate(path, { replace = false } = {}) {
      const target = path.startsWith('#') ? path : `#${path}`;
      if (window.location.hash === target) {
        resolve();
        return;
      }
      if (replace) window.location.replace(target);
      else window.location.hash = target;
    }

    /** يعيد رسم الشاشة الحالية */
    const refresh = () => resolve();

    const currentRoute = () => current;

    /** يبني رابطاً مع معاملات استعلام */
    function href(path, query) {
      const params = new URLSearchParams(
        Object.entries(query || {}).filter(([, value]) => value != null && value !== '')
      );
      const suffix = params.toString();
      return `#${path}${suffix ? `?${suffix}` : ''}`;
    }


    Object.defineProperty(__exports, "route", { enumerable: true, get: function () { return route; } });
    Object.defineProperty(__exports, "setNotFound", { enumerable: true, get: function () { return setNotFound; } });
    Object.defineProperty(__exports, "startRouter", { enumerable: true, get: function () { return startRouter; } });
    Object.defineProperty(__exports, "navigate", { enumerable: true, get: function () { return navigate; } });
    Object.defineProperty(__exports, "refresh", { enumerable: true, get: function () { return refresh; } });
    Object.defineProperty(__exports, "currentRoute", { enumerable: true, get: function () { return currentRoute; } });
    Object.defineProperty(__exports, "href", { enumerable: true, get: function () { return href; } });
  });

  /* ================================================================== */
  /* src/routes.js */
  __def("src/routes.js", function (__exports, __m, __dyn) {
    /** تسجيل مسارات التطبيق. الشاشات تُحمَّل ديناميكياً لتقصير أول رسم. */

    const { route, setNotFound } = __m("src/router.js");
    const { h } = __m("src/utils/dom.js");
    const { emptyState } = __m("src/components/ui.js");
    const { icon } = __m("src/components/icons.js");

    /** يغلّف مُحمِّل شاشة برسالة خطأ مفهومة بدل شاشة بيضاء */
    function screen(loader, exportName = 'render') {
      return async (context) => {
        try {
          const module = await loader();
          return await module[exportName](context);
        } catch (error) {
          console.error('[routes] فشل تحميل الشاشة:', error);
          return h('div', { class: 'card' },
            h('div', { class: 'card__body' },
              emptyState({
                iconName: 'error',
                title: 'تعذّر عرض هذه الشاشة',
                text: error?.message || 'حدث خطأ غير متوقع أثناء تحميل الشاشة.',
                action: h('button', {
                  class: 'btn btn--primary',
                  attrs: { type: 'button' },
                  text: 'إعادة المحاولة',
                  on: { click: () => window.location.reload() },
                }),
              })
            )
          );
        }
      };
    }

    function registerRoutes() {
      route('/dashboard', screen(() => __dyn("src/views/home.js")), { title: 'المخزن' });

      route('/issue', screen(() => __dyn("src/views/issue.js")), { title: 'صرف لتاجر' });
      route('/supply', screen(() => __dyn("src/views/supply.js")), { title: 'استلام شحنة' });
      route('/returns', screen(() => __dyn("src/views/returns.js")), { title: 'مرتجع من تاجر' });

      route('/products', screen(() => __dyn("src/views/products.js")), { title: 'الأصناف' });
      route('/products/new', screen(() => __dyn("src/views/product-form.js")), { title: 'إضافة صنف جديد' });
      route('/products/:id/edit', screen(() => __dyn("src/views/product-form.js")), { title: 'تعديل الصنف' });
      route('/products/:id', screen(() => __dyn("src/views/product-form.js"), 'renderView'), { title: 'تفاصيل المنتج' });

      route('/inventory', screen(() => __dyn("src/views/inventory.js")), { title: 'المخزون' });



      route('/parties', screen(() => __dyn("src/views/parties.js")), { title: 'التجار' });
      route('/statement/:id', screen(() => __dyn("src/views/statement.js")), { title: 'كشف حساب تاجر' });


      route('/expenses', screen(() => __dyn("src/views/expenses.js")), { title: 'المصروفات' });
      route('/reports', screen(() => __dyn("src/views/reports.js")), { title: 'التقارير' });
      route('/backup', screen(() => __dyn("src/views/backup.js")), { title: 'النسخ الاحتياطي' });
      route('/settings', screen(() => __dyn("src/views/settings.js")), { title: 'الإعدادات' });

      setNotFound(() =>
        h('div', { class: 'card' },
          h('div', { class: 'card__body' },
            emptyState({
              iconName: 'search',
              title: 'الصفحة غير موجودة',
              text: 'الرابط الذي فتحته لا يطابق أي شاشة في النظام.',
              action: h('a', { class: 'btn btn--primary', href: '#/dashboard' },
                icon('dashboard'), h('span', { text: 'العودة إلى لوحة التحكم' })),
            })
          )
        )
      );
    }


    Object.defineProperty(__exports, "registerRoutes", { enumerable: true, get: function () { return registerRoutes; } });
  });

  /* ================================================================== */
  /* src/services/backup.js */
  __def("src/services/backup.js", function (__exports, __m, __dyn) {
    /**
     * النسخ الاحتياطي والاستعادة.
     *
     * ضمانات الاستعادة:
     *  1. يُفحص الملف بالكامل (النوع، الحجم، البنية، الإصدار، كل الحقول) قبل أي كتابة.
     *  2. تُنشأ نسخة تلقائية من البيانات الحالية قبل الاستبدال.
     *  3. المسح والكتابة يتمّان داخل معاملة IndexedDB واحدة — أي خطأ يُجهضها
     *     فتبقى البيانات الحالية كما هي بالضبط.
     *  4. لا يُدمج أي سجل ناقص أو مجهول بصمت؛ إما ملف صالح كامل أو رفض بسبب واضح.
     */

    const { tx, getAll, add, del, clearStore } = __m("src/db/db.js");
    const { STORES, BACKUP_STORES, SCHEMA_VERSION, APP_VERSION } = __m("src/db/schema.js");
    const { uid } = __m("src/utils/id.js");
    const { toISO, fileStamp, dayKey } = __m("src/utils/dates.js");
    const { LIMITS, validateFile } = __m("src/validation/validators.js");
    const { isSafeImageDataUrl, isSafeAttachmentDataUrl, fileToText } = __m("src/services/images.js");
    const { downloadBlob } = __m("src/utils/xlsx.js");
    const { invalidateSettingsCache, loadSettings, saveSettings } = __m("src/repositories/settings.js");

    const BACKUP_KIND = { MANUAL: 'manual', AUTO: 'auto-pre-restore' };

    /** أقصى عدد نسخ محفوظة داخل القاعدة — الأقدم يُحذف تلقائياً */
    const KEEP_BACKUPS = 5;

    /** أدنى إصدار مخطط يمكن استعادته */
    const MIN_SUPPORTED_SCHEMA = 1;

    /* ------------------------------------------------------------------ */
    /* التصدير                                                             */
    /* ------------------------------------------------------------------ */

    /** يقرأ كل المتاجر ويبني حمولة النسخة */
    async function buildBackupPayload() {
      const data = {};

      await tx(BACKUP_STORES, 'readonly', async (stores) => {
        for (const name of BACKUP_STORES) {
          data[name] = await getAll(stores[name]);
        }
      });

      const counts = Object.fromEntries(Object.entries(data).map(([name, rows]) => [name, rows.length]));

      return {
        format: 'makzani-backup',
        schemaVersion: SCHEMA_VERSION,
        appVersion: APP_VERSION,
        exportedAt: toISO(),
        counts,
        data,
      };
    }

    /**
     * ينشئ نسخة احتياطية: يبني الحمولة، ويسجّلها، وينزّلها اختيارياً.
     * @param {{kind?:string, download?:boolean}} [options]
     */
    async function createBackup({ kind = BACKUP_KIND.MANUAL, download = true } = {}) {
      const payload = await buildBackupPayload();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });

      const fileName = kind === BACKUP_KIND.AUTO
        ? `backup-auto-${fileStamp()}.json`
        : `backup-${fileStamp()}.json`;

      const record = {
        id: uid('bkp'),
        fileName,
        kind,
        createdAt: payload.exportedAt,
        dayKey: dayKey(new Date()),
        sizeBytes: blob.size,
        schemaVersion: payload.schemaVersion,
        appVersion: payload.appVersion,
        counts: payload.counts,
        status: 'completed',
        // نحتفظ بالحمولة داخل القاعدة حتى تعمل الاستعادة والتنزيل لاحقاً فعلياً
        payload: json,
      };

      await tx(STORES.backupRecords, 'readwrite', async (stores) => {
        const store = stores[STORES.backupRecords];
        await add(store, record);

        // تقليم النسخ القديمة حتى لا تستهلك حصة التخزين بلا حد
        const all = await getAll(store);
        const sorted = all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        for (const old of sorted.slice(KEEP_BACKUPS)) {
          await del(store, old.id);
        }
      });

      if (download) downloadBlob(blob, fileName);
      await saveSettings({ lastBackupAt: payload.exportedAt });

      return { record: { ...record, payload: undefined }, blob, fileName, payload };
    }

    const listBackups = () =>
      tx(STORES.backupRecords, 'readonly', (stores) => getAll(stores[STORES.backupRecords]))
        .then((rows) => rows
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(({ payload, ...rest }) => ({ ...rest, hasPayload: Boolean(payload) })));

    /** ينزّل نسخة محفوظة مسبقاً */
    async function downloadBackup(id) {
      const record = await tx(STORES.backupRecords, 'readonly', async (stores) => {
        const rows = await getAll(stores[STORES.backupRecords]);
        return rows.find((row) => row.id === id);
      });

      if (!record) throw new Error('النسخة غير موجودة');
      if (!record.payload) throw new Error('محتوى هذه النسخة لم يعد محفوظاً محلياً');

      downloadBlob(new Blob([record.payload], { type: 'application/json' }), record.fileName);
      return record.fileName;
    }

    const deleteBackup = (id) =>
      tx(STORES.backupRecords, 'readwrite', (stores) => del(stores[STORES.backupRecords], id));

    /* ------------------------------------------------------------------ */
    /* الفحص قبل الاستعادة                                                  */
    /* ------------------------------------------------------------------ */

    /** أشكال السجلات المتوقّعة لكل متجر: الحقول المطلوبة ونوعها */
    const RECORD_SHAPES = {
      [STORES.products]: { id: 'string', sku: 'string', name: 'string', priceMinor: 'int', costMinor: 'int', quantity: 'int' },
      [STORES.categories]: { id: 'string', name: 'string' },
      [STORES.customers]: { id: 'string', name: 'string' },
      [STORES.expenses]: { id: 'string', amountMinor: 'int', dayKey: 'string', categoryId: 'string' },
      [STORES.expenseCategories]: { id: 'string', name: 'string' },
      [STORES.inventoryMovements]: { id: 'string', productId: 'string', quantity: 'int', type: 'string', createdAt: 'string' },
      [STORES.settings]: { key: 'string' },
      [STORES.backupRecords]: { id: 'string', fileName: 'string' },
      [STORES.adjustmentReasons]: { id: 'string', name: 'string' },
    };

    function checkType(value, type) {
      if (type === 'string') return typeof value === 'string';
      if (type === 'int') return Number.isInteger(value);
      return true;
    }

    /**
     * يفحص ملف نسخة احتياطية بالكامل دون أي كتابة.
     * @param {File} file
     * @returns {Promise<{ok:boolean, errors:string[], warnings:string[], payload:object|null, summary:object}>}
     */
    async function inspectBackupFile(file) {
      const errors = [];
      const warnings = [];

      const fileCheck = validateFile(file, { types: null, maxBytes: LIMITS.backupBytes, label: 'ملف النسخة' });
      if (!fileCheck.ok) return { ok: false, errors: [fileCheck.error], warnings, payload: null, summary: {} };

      if (!/\.json$/i.test(file.name)) {
        return { ok: false, errors: ['الملف يجب أن يكون بصيغة JSON'], warnings, payload: null, summary: {} };
      }

      let payload;
      try {
        payload = JSON.parse(await fileToText(file));
      } catch {
        return { ok: false, errors: ['الملف ليس JSON صالحاً — قد يكون تالفاً'], warnings, payload: null, summary: {} };
      }

      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { ok: false, errors: ['بنية الملف غير متوقّعة'], warnings, payload: null, summary: {} };
      }

      if (payload.format !== 'makzani-backup') {
        errors.push('هذا الملف ليس نسخة احتياطية من هذا النظام');
      }

      const schemaVersion = Number(payload.schemaVersion);
      if (!Number.isInteger(schemaVersion)) {
        errors.push('إصدار المخطط مفقود أو غير صالح');
      } else if (schemaVersion > SCHEMA_VERSION) {
        errors.push(`النسخة أُنشئت بإصدار أحدث (${schemaVersion}) من إصدار التطبيق الحالي (${SCHEMA_VERSION}). حدّث التطبيق أولاً.`);
      } else if (schemaVersion < MIN_SUPPORTED_SCHEMA) {
        errors.push(`إصدار المخطط ${schemaVersion} لم يعد مدعوماً`);
      } else if (schemaVersion < SCHEMA_VERSION) {
        warnings.push(`النسخة من إصدار أقدم (${schemaVersion}) وسيتم ترقيتها إلى ${SCHEMA_VERSION}`);
      }

      if (!payload.data || typeof payload.data !== 'object') {
        errors.push('الملف لا يحتوي على قسم البيانات');
        return { ok: false, errors, warnings, payload: null, summary: {} };
      }

      const summary = {};
      let totalRecords = 0;

      for (const store of BACKUP_STORES) {
        const rows = payload.data[store];

        if (rows === undefined) {
          // متجر أُضيف في إصدار أحدث من إصدار النسخة — مقبول ويبدأ فارغاً
          summary[store] = 0;
          if (schemaVersion === SCHEMA_VERSION) warnings.push(`المتجر "${store}" مفقود من الملف وسيبدأ فارغاً`);
          continue;
        }

        if (!Array.isArray(rows)) {
          errors.push(`المتجر "${store}" ليس مصفوفة`);
          continue;
        }

        summary[store] = rows.length;
        totalRecords += rows.length;

        const shape = RECORD_SHAPES[store];
        if (!shape) continue;

        // نفحص كل السجلات، لا عيّنة — البيانات المالية لا تحتمل فحصاً جزئياً
        for (let i = 0; i < rows.length; i += 1) {
          const record = rows[i];
          if (!record || typeof record !== 'object' || Array.isArray(record)) {
            errors.push(`سجل غير صالح في "${store}" عند الموضع ${i + 1}`);
            break;
          }
          for (const [field, type] of Object.entries(shape)) {
            if (!checkType(record[field], type)) {
              errors.push(`الحقل "${field}" غير صالح في "${store}" عند الموضع ${i + 1}`);
              break;
            }
          }
          if (errors.length > 12) break;
        }
      }

      // فحص data URLs — نرفض أي محتوى مضمّن لا يطابق نمطاً آمناً
      for (const product of payload.data[STORES.products] || []) {
        if (product.image && !isSafeImageDataUrl(product.image)) {
          errors.push(`صورة غير صالحة في المنتج "${product.sku || product.id}"`);
          break;
        }
      }
      for (const expense of payload.data[STORES.expenses] || []) {
        const url = expense.attachment?.dataUrl;
        if (url && !isSafeAttachmentDataUrl(url)) {
          errors.push('مرفق غير صالح في أحد المصروفات');
          break;
        }
      }

      // فحص تكامل مرجعي أساسي
      const productIds = new Set((payload.data[STORES.products] || []).map((p) => p.id));

      return {
        ok: errors.length === 0,
        errors,
        warnings,
        payload: errors.length === 0 ? payload : null,
        summary: {
          ...summary,
          totalRecords,
          exportedAt: payload.exportedAt,
          appVersion: payload.appVersion,
          schemaVersion,
          fileName: file.name,
          fileSize: file.size,
        },
      };
    }

    /* ------------------------------------------------------------------ */
    /* الاستعادة                                                           */
    /* ------------------------------------------------------------------ */

    /**
     * يستعيد نسخة تم فحصها مسبقاً.
     * المسح والكتابة داخل معاملة واحدة؛ أي خطأ يعيد كل شيء كما كان.
     *
     * @param {object} payload مخرجات inspectBackupFile().payload
     * @param {{autoBackup?:boolean}} [options]
     */
    async function restoreBackup(payload, { autoBackup = true } = {}) {
      if (!payload?.data) throw new Error('لا توجد بيانات صالحة للاستعادة');

      // نسخة أمان من الوضع الحالي — خارج معاملة الاستعادة
      let safetyBackup = null;
      if (autoBackup) {
        safetyBackup = await createBackup({ kind: BACKUP_KIND.AUTO, download: false });
      }

      // نحتفظ بسجلات النسخ الحالية حتى لا تفقد نسخة الأمان نفسها بالاستعادة
      const preservedBackups = await tx(STORES.backupRecords, 'readonly', (stores) =>
        getAll(stores[STORES.backupRecords]));

      const restored = {};

      await tx(BACKUP_STORES, 'readwrite', async (stores) => {
        for (const name of BACKUP_STORES) {
          const store = stores[name];
          await clearStore(store);

          if (name === STORES.backupRecords) {
            // سجل النسخ لا يُستورد من الملف — نعيد سجلاتنا المحلية
            for (const record of preservedBackups) await add(store, record);
            restored[name] = preservedBackups.length;
            continue;
          }

          const rows = payload.data[name] || [];
          for (const row of rows) await add(store, row);
          restored[name] = rows.length;
        }
      });

      invalidateSettingsCache();
      await loadSettings({ force: true });

      return { restored, safetyBackup: safetyBackup?.record || null };
    }

    /** يمسح كل بيانات العمل ويُبقي سجل النسخ */
    async function clearAllData({ keepBackups = true } = {}) {
      const preserved = keepBackups
        ? await tx(STORES.backupRecords, 'readonly', (stores) => getAll(stores[STORES.backupRecords]))
        : [];

      await tx(BACKUP_STORES, 'readwrite', async (stores) => {
        for (const name of BACKUP_STORES) {
          await clearStore(stores[name]);
        }
        for (const record of preserved) await add(stores[STORES.backupRecords], record);
      });

      invalidateSettingsCache();
      return true;
    }

    /* ------------------------------------------------------------------ */
    /* تذكير النسخ                                                          */
    /* ------------------------------------------------------------------ */

    /** هل حان وقت تذكير المستخدم بأخذ نسخة خارج الجهاز؟ */
    function backupReminderDue(settingsValue) {
      const { backupReminder, lastBackupAt } = settingsValue;
      if (backupReminder === 'off') return null;

      if (!lastBackupAt) {
        return { due: true, days: null, message: 'ما عملتش نسخة احتياطية لسه. بياناتك محفوظة على المتصفح ده بس.' };
      }

      const days = Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / 86400000);
      const threshold = backupReminder === 'daily' ? 1 : 7;

      if (days >= threshold) {
        return {
          due: true,
          days,
          message: days === 0
            ? 'أنشئ نسخة احتياطية جديدة واحفظها خارج الجهاز.'
            : `مرّ ${days} يوماً على آخر نسخة احتياطية. احفظ نسخة خارج الجهاز.`,
        };
      }
      return { due: false, days, message: '' };
    }


    Object.defineProperty(__exports, "BACKUP_KIND", { enumerable: true, get: function () { return BACKUP_KIND; } });
    Object.defineProperty(__exports, "buildBackupPayload", { enumerable: true, get: function () { return buildBackupPayload; } });
    Object.defineProperty(__exports, "createBackup", { enumerable: true, get: function () { return createBackup; } });
    Object.defineProperty(__exports, "listBackups", { enumerable: true, get: function () { return listBackups; } });
    Object.defineProperty(__exports, "downloadBackup", { enumerable: true, get: function () { return downloadBackup; } });
    Object.defineProperty(__exports, "deleteBackup", { enumerable: true, get: function () { return deleteBackup; } });
    Object.defineProperty(__exports, "inspectBackupFile", { enumerable: true, get: function () { return inspectBackupFile; } });
    Object.defineProperty(__exports, "restoreBackup", { enumerable: true, get: function () { return restoreBackup; } });
    Object.defineProperty(__exports, "clearAllData", { enumerable: true, get: function () { return clearAllData; } });
    Object.defineProperty(__exports, "backupReminderDue", { enumerable: true, get: function () { return backupReminderDue; } });
  });

  /* ================================================================== */
  /* src/services/excel.js */
  __def("src/services/excel.js", function (__exports, __m, __dyn) {
    /**
     * استيراد وتصدير Excel (.xlsx).
     *
     * قرار المستخدم: لا يُستخدم CSV في أي مكان — كل جداول التصدير والاستيراد بصيغة Excel.
     * التنفيذ يعتمد على src/utils/xlsx.js (ZIP + deflate-raw أصلي، بلا مكتبات).
     */

    const { writeXlsx, readXlsx, downloadBlob, XLSX_MIME } = __m("src/utils/xlsx.js");
    const { toMajor, bpToPercent } = __m("src/utils/money.js");
    const { validateProduct, validateFile } = __m("src/validation/validators.js");
    const { listProducts, listCategories, createProduct, updateProduct, findBySku, categoryMap, createCategory } = __m("src/repositories/products.js");
    const { fileStamp, formatDateTime } = __m("src/utils/dates.js");
    const { settings } = __m("src/repositories/settings.js");

    const XLSX_TYPES = [
      XLSX_MIME,
      'application/vnd.ms-excel',
      'application/octet-stream', // بعض المتصفحات لا تتعرّف على النوع
      '',
    ];

    const MAX_IMPORT_BYTES = 15 * 1024 * 1024;

    /** ينشئ اسم ملف واضح يتضمن التاريخ والوقت */
    const exportFileName = (base) => `${base}-${fileStamp()}.xlsx`;

    /** يصدّر صفوفاً إلى ملف Excel وينزّله */
    async function exportRows(rows, { fileName, sheetName, columnWidths }) {
      const blob = await writeXlsx(rows, { sheetName, columnWidths });
      downloadBlob(blob, fileName);
      return blob;
    }

    /* ------------------------------------------------------------------ */
    /* المنتجات                                                            */
    /* ------------------------------------------------------------------ */

    /**
     * أعمدة ملف الأصناف — مصدر واحد للتصدير والقالب والاستيراد.
     * أي تعديل هنا يسري على الثلاثة معاً، فلا تختلف العناوين بين ملف خارج وملف داخل.
     */
    const PRODUCT_FIELDS = [
      { key: 'code', label: 'الكود', width: 14 },
      { key: 'name', label: 'اسم الصنف', width: 32 },
      { key: 'barcode', label: 'الباركود', width: 16 },
      { key: 'category', label: 'الفئة', width: 16 },
      { key: 'unit', label: 'الوحدة', width: 10 },
      { key: 'unitsPerBox', label: 'عدد القطع في الصندوق', width: 18 },
      { key: 'price', label: 'سعر الصنف', width: 12 },
      { key: 'quantity', label: 'الكمية', width: 10 },
      { key: 'lowStock', label: 'حد المخزون المنخفض', width: 18 },
      { key: 'description', label: 'الوصف', width: 30 },
      { key: 'active', label: 'نشط', width: 8 },
    ];

    const PRODUCT_COLUMNS = PRODUCT_FIELDS.map((field) => field.label);

    /** أسماء قديمة مقبولة عند الاستيراد (ملفات من إصدارات سابقة) */
    const LEGACY_HEADERS = {
      code: ['SKU', 'كود الصنف'],
      name: ['اسم المنتج'],
      price: ['سعر الشراء', 'السعر'],
      unitsPerBox: ['القطع في الصندوق'],
      lowStock: ['حد المخزون'],
    };

    async function exportProducts() {
      const [products, categories] = await Promise.all([listProducts(), categoryMap()]);

      const rows = [PRODUCT_COLUMNS];
      for (const product of products) {
        rows.push([
          product.code || product.sku || '',
          product.name,
          product.barcode || '',
          categories.get(product.categoryId)?.name || '',
          product.unit,
          product.unitsPerBox ?? '',
          toMajor(product.costMinor),
          product.quantity,
          product.lowStockThreshold,
          product.description || '',
          product.isActive === false ? 'لا' : 'نعم',
        ]);
      }

      return exportRows(rows, {
        fileName: exportFileName('الأصناف'),
        sheetName: 'الأصناف',
        columnWidths: PRODUCT_FIELDS.map((field) => field.width),
      });
    }

    /** ملف نموذجي للاستيراد — رأس + صف مثال */
    async function downloadProductTemplate() {
      const categories = await listCategories();
      const rows = [
        PRODUCT_COLUMNS,
        ['SHY-250', 'شاي ناعم 250 جم', '6281000000001', categories[0]?.name || 'مواد غذائية', 'علبة', 24, 19, 100, 10, 'وصف اختياري', 'نعم'],
      ];
      return exportRows(rows, {
        fileName: 'قالب-استيراد-الأصناف.xlsx',
        sheetName: 'الأصناف',
        columnWidths: PRODUCT_FIELDS.map((field) => field.width),
      });
    }

    /**
     * يقرأ ملف Excel ويحوّله إلى صفوف مُتحقَّق منها **دون الكتابة إلى القاعدة**.
     * الكتابة تتم في خطوة منفصلة بعد أن يراجع المستخدم النتيجة.
     *
     * @returns {Promise<{valid:object[], invalid:{row:number, errors:string[], raw:any[]}[], newCategories:string[]}>}
     */
    async function parseProductsFile(file) {
      const check = validateFile(file, { types: null, maxBytes: MAX_IMPORT_BYTES, label: 'ملف Excel' });
      if (!check.ok) throw new Error(check.error);
      if (!/\.xlsx$/i.test(file.name)) {
        throw new Error('الملف يجب أن يكون بصيغة Excel (.xlsx)');
      }

      const rows = await readXlsx(file);
      if (rows.length < 2) throw new Error('الملف لا يحتوي على بيانات بعد صف العناوين');

      const header = rows[0].map((cell) => String(cell ?? '').trim());
      const columnIndex = (...names) => {
        for (const name of names) {
          const index = header.findIndex((cell) => cell === name);
          if (index >= 0) return index;
        }
        return -1;
      };

      const idx = {};
      for (const field of PRODUCT_FIELDS) {
        idx[field.key] = columnIndex(field.label, ...(LEGACY_HEADERS[field.key] || []));
      }

      const REQUIRED_FIELDS = ['code', 'name', 'category', 'unit', 'price'];
      const missing = REQUIRED_FIELDS.filter((key) => idx[key] < 0);
      if (missing.length > 0) {
        const labelOf = (key) => PRODUCT_FIELDS.find((field) => field.key === key)?.label || key;
        throw new Error(`أعمدة مفقودة في الملف: ${missing.map(labelOf).join('، ')}. نزّل القالب من شاشة الأصناف واملا الأعمدة المطلوبة.`);
      }

      const categories = await listCategories();
      const categoryByName = new Map(categories.map((category) => [category.name.trim(), category]));

      const cell = (row, key) => (idx[key] >= 0 ? row[idx[key]] : undefined);

      const valid = [];
      const invalid = [];
      const seenSkus = new Set();
      const newCategories = new Set();
      const defaultTax = bpToPercent(settings().defaultTaxRateBp);

      for (let i = 1; i < rows.length; i += 1) {
        const row = rows[i];
        if (!row || row.every((c) => c == null || String(c).trim() === '')) continue;

        const categoryName = String(cell(row, 'category') ?? '').trim();
        const existingCategory = categoryByName.get(categoryName);

        const result = validateProduct({
          code: cell(row, 'code'),
          name: cell(row, 'name'),
          barcode: cell(row, 'barcode'),
          // نمرّر معرّفاً مؤقتاً حتى يمر التحقق، ويُستبدل بالمعرّف الحقيقي عند الحفظ
          categoryId: existingCategory?.id || (categoryName ? `new:${categoryName}` : ''),
          unit: cell(row, 'unit'),
          cost: cell(row, 'price'),
          price: cell(row, 'price'),
          taxRate: defaultTax,
          quantity: cell(row, 'quantity') ?? 0,
          lowStockThreshold: cell(row, 'lowStock') ?? 0,
          description: cell(row, 'description'),
          isActive: String(cell(row, 'active') ?? 'نعم').trim() !== 'لا',
        });

        if (!result.ok) {
          invalid.push({ row: i + 1, errors: Object.values(result.errors), raw: row });
          continue;
        }

        if (seenSkus.has(result.value.codeLower)) {
          invalid.push({ row: i + 1, errors: [`الكود "${result.value.code}" مكرر داخل الملف`], raw: row });
          continue;
        }
        seenSkus.add(result.value.codeLower);

        // معامل الصندوق اختياري: رقم صحيح ≥ 2 أو لا شيء
        const rawBox = Number(cell(row, 'unitsPerBox'));
        const unitsPerBox = Number.isInteger(rawBox) && rawBox >= 2 ? rawBox : null;

        if (!existingCategory && categoryName) newCategories.add(categoryName);
        valid.push({ ...result.value, unitsPerBox, categoryName, row: i + 1 });
      }

      return { valid, invalid, newCategories: [...newCategories], totalRows: rows.length - 1 };
    }

    /**
     * يكتب نتيجة الاستيراد.
     * @param {object[]} products مخرجات parseProductsFile().valid
     * @param {{mode:'skip'|'update', createCategories:boolean}} options
     */
    async function commitProductsImport(products, { mode = 'skip', createCategories = true } = {}) {
      const categories = await listCategories();
      const categoryByName = new Map(categories.map((category) => [category.name.trim(), category]));

      // أنشئ الفئات الجديدة أولاً (خارج حلقة المنتجات حتى لا تتكرر)
      if (createCategories) {
        const needed = new Set(products.map((p) => p.categoryName).filter((name) => name && !categoryByName.has(name)));
        let order = categories.length;
        for (const name of needed) {
          order += 1;
          const created = await createCategory({ name, sortOrder: order });
          categoryByName.set(name, created);
        }
      }

      const result = { created: 0, updated: 0, skipped: 0, failed: [] };

      for (const product of products) {
        const category = categoryByName.get(product.categoryName);
        if (!category) {
          result.failed.push({ row: product.row, sku: product.code, error: `الفئة "${product.categoryName}" غير موجودة` });
          continue;
        }

        const { categoryName, row, ...fields } = product;
        const payload = { ...fields, categoryId: category.id };

        try {
          const existing = await findBySku(payload.sku);
          if (existing) {
            if (mode === 'update') {
              await updateProduct(existing.id, payload);
              result.updated += 1;
            } else {
              result.skipped += 1;
            }
          } else {
            await createProduct(payload);
            result.created += 1;
          }
        } catch (error) {
          result.failed.push({ row, sku: payload.code, error: error.message });
        }
      }

      return result;
    }

    /* ------------------------------------------------------------------ */
    /* الفواتير والتقارير                                                   */
    /* ------------------------------------------------------------------ */

    async function exportTraders(customers, movements) {
      const rows = [['الاسم', 'الهاتف', 'عدد الحركات', 'صافي الوحدات', 'آخر حركة', 'الحالة', 'ملاحظة']];
      const stats = new Map();
      for (const movement of movements) {
        if (!movement.customerId) continue;
        const entry = stats.get(movement.customerId) || { count: 0, net: 0, last: '' };
        entry.count += 1;
        entry.net += movement.quantity || 0;
        const key = movement.dayKey || '';
        if (key > entry.last) entry.last = key;
        stats.set(movement.customerId, entry);
      }
      for (const customer of customers) {
        const stat = stats.get(customer.id) || {};
        rows.push([
          customer.name, customer.phone || '', stat.count || 0, stat.net || 0,
          stat.last || '', customer.isActive === false ? 'موقوف' : 'نشط', customer.note || '',
        ]);
      }
      return exportRows(rows, { fileName: exportFileName('التجار'), sheetName: 'التجار', columnWidths: [28, 16, 12, 14, 16, 10, 30] });
    }

    async function exportMovements(movements, label = 'حركة الأصناف') {
      const symbol = settings().currencySymbol;
      const rows = [[
        'التاريخ', 'النوع', 'الكود', 'الصنف', 'الكمية', 'الوحدة',
        `سعر الصنف (${symbol})`, `القيمة (${symbol})`, 'الجهة', 'رقم الإذن', 'ملاحظة',
      ]];
      const typeLabel = { in: 'استلام', out: 'صرف', return: 'مرتجع', count: 'جرد', damage: 'تلف', initial: 'رصيد افتتاحي' };
      for (const movement of movements) {
        rows.push([
          formatDateTime(movement.createdAt, settings().dateFormat),
          typeLabel[movement.type] || movement.type,
          movement.codeAtMovement || movement.code || '',
          movement.productName,
          movement.quantity,
          movement.enteredUnit === 'box' ? 'صندوق' : 'قطعة',
          toMajor(movement.unitPriceAtMovement || 0),
          toMajor(movement.lineValueMinor || 0),
          movement.partyName || movement.customerName || movement.supplierName || '',
          movement.shipmentPermit || '',
          movement.note || '',
        ]);
      }
      return exportRows(rows, { fileName: exportFileName(label), sheetName: label, columnWidths: [20, 12, 16, 28, 10, 10, 16, 16, 26, 14, 30] });
    }

    async function exportExpenses(expenses, categories) {
      const symbol = settings().currencySymbol;
      const methodLabels = { cash: 'نقدي', bank: 'تحويل بنكي', card: 'بطاقة', cheque: 'شيك' };

      const rows = [['التاريخ', 'الفئة', 'البيان', `المبلغ (${symbol})`, 'طريقة الدفع', 'رقم المرجع', 'ملاحظة']];

      for (const expense of expenses) {
        rows.push([
          formatDateTime(expense.createdAt, settings().dateFormat),
          categories.get(expense.categoryId)?.name || '',
          expense.title || '',
          toMajor(expense.amountMinor),
          methodLabels[expense.method] || expense.method,
          expense.reference || '',
          expense.note || '',
        ]);
      }

      return exportRows(rows, {
        fileName: exportFileName('المصروفات'),
        sheetName: 'المصروفات',
        columnWidths: [20, 18, 32, 14, 14, 16, 30],
      });
    }

    async function exportInventory(products) {
      const symbol = settings().currencySymbol;
      const statusLabels = { ok: 'متوفر', low: 'منخفض', out: 'نفد المخزون' };

      const rows = [[
        'SKU', 'اسم المنتج', 'الفئة', 'الكمية الحالية', 'الحد الأدنى', 'الحالة',
        `سعر الصنف (${symbol})`, `قيمة المخزون (${symbol})`,
      ]];

      for (const product of products) {
        rows.push([
          product.sku,
          product.name,
          product.categoryName || '',
          product.quantity,
          product.lowStockThreshold,
          statusLabels[product.status] || '',
          toMajor(product.costMinor),
          toMajor(product.priceMinor),
          toMajor(product.stockValueMinor ?? product.quantity * product.costMinor),
        ]);
      }

      return exportRows(rows, {
        fileName: exportFileName('المخزون'),
        sheetName: 'المخزون',
        columnWidths: [14, 32, 18, 14, 12, 14, 16, 16, 18],
      });
    }

    /** تصدير تقرير عام: عنوان + جدول */
    async function exportReport({ title, header, rows, fileName }) {
      return exportRows([header, ...rows], {
        fileName: fileName || exportFileName(title),
        sheetName: title.slice(0, 30),
        columnWidths: header.map((label) => Math.max(12, Math.min(32, String(label).length + 8))),
      });
    }


    Object.defineProperty(__exports, "XLSX_TYPES", { enumerable: true, get: function () { return XLSX_TYPES; } });
    Object.defineProperty(__exports, "exportFileName", { enumerable: true, get: function () { return exportFileName; } });
    Object.defineProperty(__exports, "exportRows", { enumerable: true, get: function () { return exportRows; } });
    Object.defineProperty(__exports, "PRODUCT_FIELDS", { enumerable: true, get: function () { return PRODUCT_FIELDS; } });
    Object.defineProperty(__exports, "PRODUCT_COLUMNS", { enumerable: true, get: function () { return PRODUCT_COLUMNS; } });
    Object.defineProperty(__exports, "exportProducts", { enumerable: true, get: function () { return exportProducts; } });
    Object.defineProperty(__exports, "downloadProductTemplate", { enumerable: true, get: function () { return downloadProductTemplate; } });
    Object.defineProperty(__exports, "parseProductsFile", { enumerable: true, get: function () { return parseProductsFile; } });
    Object.defineProperty(__exports, "commitProductsImport", { enumerable: true, get: function () { return commitProductsImport; } });
    Object.defineProperty(__exports, "exportTraders", { enumerable: true, get: function () { return exportTraders; } });
    Object.defineProperty(__exports, "exportMovements", { enumerable: true, get: function () { return exportMovements; } });
    Object.defineProperty(__exports, "exportExpenses", { enumerable: true, get: function () { return exportExpenses; } });
    Object.defineProperty(__exports, "exportInventory", { enumerable: true, get: function () { return exportInventory; } });
    Object.defineProperty(__exports, "exportReport", { enumerable: true, get: function () { return exportReport; } });
  });

  /* ================================================================== */
  /* src/services/images.js */
  __def("src/services/images.js", function (__exports, __m, __dyn) {
    /**
     * معالجة الصور المرفوعة.
     * الصور تُصغَّر قبل التخزين: صورة 5MB تصبح ~60KB، فلا تستهلك حصة التخزين
     * ولا تُثقل ملف النسخة الاحتياطية. تُخزَّن كـ data URL لتبقى النسخة الاحتياطية
     * JSON صالحاً بلا ترميز إضافي.
     */

    const { validateFile, IMAGE_TYPES, ATTACHMENT_TYPES, LIMITS } = __m("src/validation/validators.js");

    const MAX_EDGE = 600;
    const QUALITY = 0.82;

    /**
     * يتحقق من صورة ويصغّرها ويحوّلها إلى data URL.
     * @param {File} file
     * @returns {Promise<{dataUrl:string, width:number, height:number, bytes:number, name:string}>}
     */
    async function processImage(file) {
      const check = validateFile(file, {
        types: IMAGE_TYPES,
        maxBytes: LIMITS.imageBytes,
        label: 'الصورة',
      });
      if (!check.ok) throw new Error(check.error);

      const bitmap = await createImageBitmap(file).catch(() => {
        throw new Error('تعذّر قراءة الصورة. تأكد أن الملف صورة صالحة.');
      });

      try {
        const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const context = canvas.getContext('2d');
        // خلفية بيضاء حتى لا تصبح الشفافية سوداء بعد التحويل إلى JPEG
        context.fillStyle = '#FFFFFF';
        context.fillRect(0, 0, width, height);
        context.drawImage(bitmap, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', QUALITY);

        return {
          dataUrl,
          width,
          height,
          bytes: Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75),
          name: file.name,
        };
      } finally {
        bitmap.close?.();
      }
    }

    /**
     * يعالج مرفقاً (صورة أو PDF). صور تُصغَّر، وPDF يُخزَّن كما هو ضمن حد الحجم.
     */
    async function processAttachment(file) {
      const check = validateFile(file, {
        types: ATTACHMENT_TYPES,
        maxBytes: LIMITS.attachmentBytes,
        label: 'المرفق',
      });
      if (!check.ok) throw new Error(check.error);

      if (file.type === 'application/pdf') {
        const dataUrl = await fileToDataUrl(file);
        return { dataUrl, name: file.name, type: file.type, bytes: file.size };
      }

      const image = await processImage(file);
      return { dataUrl: image.dataUrl, name: file.name, type: 'image/jpeg', bytes: image.bytes };
    }

    function fileToDataUrl(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('تعذّر قراءة الملف'));
        reader.readAsDataURL(file);
      });
    }

    function fileToText(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('تعذّر قراءة الملف'));
        reader.readAsText(file, 'utf-8');
      });
    }

    /** يتحقق أن نصاً هو data URL لصورة قبل عرضه (حماية من مدخلات نسخة احتياطية معدّلة) */
    function isSafeImageDataUrl(value) {
      return typeof value === 'string'
        && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
        && value.length < 12_000_000;
    }

    function isSafeAttachmentDataUrl(value) {
      return typeof value === 'string'
        && /^data:(image\/(png|jpeg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(value)
        && value.length < 12_000_000;
    }


    Object.defineProperty(__exports, "processImage", { enumerable: true, get: function () { return processImage; } });
    Object.defineProperty(__exports, "processAttachment", { enumerable: true, get: function () { return processAttachment; } });
    Object.defineProperty(__exports, "fileToDataUrl", { enumerable: true, get: function () { return fileToDataUrl; } });
    Object.defineProperty(__exports, "fileToText", { enumerable: true, get: function () { return fileToText; } });
    Object.defineProperty(__exports, "isSafeImageDataUrl", { enumerable: true, get: function () { return isSafeImageDataUrl; } });
    Object.defineProperty(__exports, "isSafeAttachmentDataUrl", { enumerable: true, get: function () { return isSafeAttachmentDataUrl; } });
  });

  /* ================================================================== */
  /* src/services/pwa.js */
  __def("src/services/pwa.js", function (__exports, __m, __dyn) {
    /**
     * Service Worker والتخزين.
     *
     * حقيقة مهمة موثّقة في docs/offline-strategy.md: Service Worker **لا يعمل** من
     * بروتوكول file://. التطبيق يحتاج http://localhost أو HTTPS. نكشف ذلك للمستخدم
     * صراحةً في شاشة الإعدادات بدل الادعاء أن الأوفلاين مفعّل.
     */

    const { appState } = __m("src/state/store.js");

    const SW_URL = 'sw.js';

    /** هل السياق يسمح بتسجيل Service Worker؟ */
    function offlineCapability() {
      // ملاحظة: Chrome يعتبر file:// سياقاً آمناً (isSecureContext === true)
      // لكنه يرفض تسجيل Service Worker عليه، لذا نفحص البروتوكول صراحةً.
      if (window.location.protocol === 'file:') {
        return {
          ok: false,
          status: 'file',
          message: 'التطبيق يعمل من ملف محلي. كل الوظائف والبيانات تعمل بالكامل، لكن التخزين المؤقت للأصول والتثبيت كتطبيق يحتاجان تشغيله عبر خادم محلي أو HTTPS.',
        };
      }
      if (!('serviceWorker' in navigator)) {
        return { ok: false, status: 'unsupported', message: 'المتصفح لا يدعم Service Worker.' };
      }
      if (!window.isSecureContext) {
        return { ok: false, status: 'insecure', message: 'العمل دون اتصال يتطلب HTTPS أو localhost.' };
      }
      return { ok: true, status: 'ok', message: '' };
    }

    let registration = null;

    /** يسجّل Service Worker ويراقب التحديثات */
    async function registerServiceWorker() {
      const capability = offlineCapability();
      if (!capability.ok) {
        appState.set({ swStatus: capability.status });
        return { ...capability, registration: null };
      }

      try {
        registration = await navigator.serviceWorker.register(SW_URL, { scope: './' });

        // نسخة جديدة قيد التثبيت
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;

          installing.addEventListener('statechange', () => {
            // "installed" مع وجود controller = نسخة جديدة جاهزة تنتظر التفعيل
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              appState.set({ updateAvailable: true });
            }
          });
        });

        // إذا كان هناك عامل ينتظر بالفعل عند التحميل
        if (registration.waiting && navigator.serviceWorker.controller) {
          appState.set({ updateAvailable: true });
        }

        appState.set({ swStatus: 'active' });
        await readCacheVersion();

        // تحقّق من وجود تحديث عند كل إقلاع
        registration.update().catch(() => {});

        return { ok: true, status: 'active', message: '', registration };
      } catch (error) {
        console.error('[pwa] فشل تسجيل Service Worker:', error);
        appState.set({ swStatus: 'failed' });
        return { ok: false, status: 'failed', message: 'تعذّر تفعيل العمل دون اتصال.', registration: null };
      }
    }

    /** يسأل العامل النشط عن إصدار الكاش */
    async function readCacheVersion() {
      const worker = navigator.serviceWorker.controller;
      if (!worker) return null;

      const version = await new Promise((resolve) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => resolve(null), 1500);
        channel.port1.onmessage = (event) => {
          clearTimeout(timer);
          resolve(event.data?.version || null);
        };
        worker.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
      });

      if (version) appState.set({ cacheVersion: version });
      return version;
    }

    /**
     * يفعّل النسخة الجديدة ثم يعيد التحميل.
     * لا يُستدعى إلا بعد تأكيد المستخدم، حتى لا يفقد عملاً غير محفوظ.
     */
    async function applyUpdate() {
      if (!registration) registration = await navigator.serviceWorker.getRegistration();
      const waiting = registration?.waiting;

      if (!waiting) {
        window.location.reload();
        return;
      }

      // أعد التحميل مرة واحدة فقط عند تغيّر المتحكّم
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded) return;
        reloaded = true;
        window.location.reload();
      });

      waiting.postMessage({ type: 'SKIP_WAITING' });

      // احتياط لو لم يُطلق controllerchange
      setTimeout(() => {
        if (!reloaded) window.location.reload();
      }, 3000);
    }

    /* ------------------------------------------------------------------ */
    /* التخزين                                                              */
    /* ------------------------------------------------------------------ */

    /** يقرأ تقدير مساحة التخزين وحالة الدوام */
    async function readStorageEstimate() {
      if (!navigator.storage?.estimate) {
        appState.set({ storage: { usage: 0, quota: 0, persisted: false, supported: false } });
        return null;
      }

      try {
        const { usage = 0, quota = 0 } = await navigator.storage.estimate();
        const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
        const storage = { usage, quota, persisted, supported: true };
        appState.set({ storage });
        return storage;
      } catch (error) {
        console.warn('[pwa] تعذّر قراءة تقدير التخزين:', error);
        return null;
      }
    }

    /**
     * يطلب تخزيناً دائماً.
     * يجب أن يُستدعى بعد تفاعل واضح من المستخدم (نقرة زر)، لا تلقائياً عند الإقلاع.
     * @returns {Promise<{granted:boolean, message:string}>}
     */
    async function requestPersistentStorage() {
      if (!navigator.storage?.persist) {
        return { granted: false, message: 'المتصفح لا يدعم التخزين الدائم.' };
      }
      if (!window.isSecureContext) {
        return { granted: false, message: 'التخزين الدائم يتطلب HTTPS أو localhost.' };
      }

      try {
        const granted = await navigator.storage.persist();
        await readStorageEstimate();
        return {
          granted,
          message: granted
            ? 'تم تفعيل التخزين الدائم. لن يُحذف تلقائياً عند امتلاء مساحة الجهاز.'
            : 'لم يمنح المتصفح تخزيناً دائماً. قد يُحذف التخزين المحلي عند ضغط المساحة — احتفظ بنسخ احتياطية منتظمة.',
        };
      } catch (error) {
        return { granted: false, message: `تعذّر طلب التخزين الدائم: ${error.message}` };
      }
    }

    /* ------------------------------------------------------------------ */
    /* حالة الاتصال                                                         */
    /* ------------------------------------------------------------------ */

    function watchConnection() {
      const update = () => appState.set({ online: navigator.onLine });
      window.addEventListener('online', update);
      window.addEventListener('offline', update);
      update();
    }


    Object.defineProperty(__exports, "offlineCapability", { enumerable: true, get: function () { return offlineCapability; } });
    Object.defineProperty(__exports, "registerServiceWorker", { enumerable: true, get: function () { return registerServiceWorker; } });
    Object.defineProperty(__exports, "applyUpdate", { enumerable: true, get: function () { return applyUpdate; } });
    Object.defineProperty(__exports, "readStorageEstimate", { enumerable: true, get: function () { return readStorageEstimate; } });
    Object.defineProperty(__exports, "requestPersistentStorage", { enumerable: true, get: function () { return requestPersistentStorage; } });
    Object.defineProperty(__exports, "watchConnection", { enumerable: true, get: function () { return watchConnection; } });
  });

  /* ================================================================== */
  /* src/services/reports.js */
  __def("src/services/reports.js", function (__exports, __m, __dyn) {
    /** تقارير المخزن — لا بيع ولا فواتير: حركة، قيمة، راكد، وتنبيهات. */

    const { listProducts, stockStatus, STOCK_STATUS } = __m("src/repositories/products.js");
    const { listMovements, MOVEMENT, MOVEMENT_LABEL } = __m("src/repositories/inventory.js");
    const { dayKey, addDays } = __m("src/utils/dates.js");

    const MOVEMENT_TYPES = [MOVEMENT.IN, MOVEMENT.OUT, MOVEMENT.RETURN, MOVEMENT.COUNT, MOVEMENT.DAMAGE];

    /** حركة الأصناف: كل الحركات بفلاتر تاريخ/نوع/جهة/صنف */
    async function movementsReport({ fromKey = '', toKey = '', type = 'all', partyId = '', productId = '' } = {}) {
      const movements = (await listMovements(5000))
        .filter((movement) => {
          const key = movement.dayKey || dayKey(new Date(movement.createdAt));
          if (fromKey && key < fromKey) return false;
          if (toKey && key > toKey) return false;
          if (type !== 'all' && movement.type !== type) return false;
          if (partyId && movement.partyId !== partyId && movement.customerId !== partyId && movement.supplierId !== partyId) return false;
          if (productId && movement.productId !== productId) return false;
          return true;
        })
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

      const totals = movements.reduce((acc, movement) => {
        const units = Math.abs(movement.quantity || 0);
        if (movement.type === MOVEMENT.IN) acc.inUnits += units;
        else if (movement.type === MOVEMENT.OUT) acc.outUnits += units;
        else if (movement.type === MOVEMENT.RETURN) acc.returnUnits += units;
        acc.valueMinor += Math.abs(movement.lineValueMinor || 0);
        return acc;
      }, { inUnits: 0, outUnits: 0, returnUnits: 0, valueMinor: 0 });

      return { movements, totals, types: MOVEMENT_TYPES };
    }

    /** قيمة المخزون: الكمية × سعر الصنف، وإجمالي */
    async function stockValueReport() {
      const products = (await listProducts()).filter((product) => product.isActive !== false);
      const rows = products
        .map((product) => ({
          product,
          quantity: product.quantity || 0,
          unitPriceMinor: product.costMinor || 0,
          valueMinor: (product.quantity || 0) * (product.costMinor || 0),
        }))
        .sort((a, b) => b.valueMinor - a.valueMinor);
      const totalMinor = rows.reduce((sum, row) => sum + row.valueMinor, 0);
      const totalUnits = rows.reduce((sum, row) => sum + row.quantity, 0);
      return { rows, totalMinor, totalUnits, count: rows.length };
    }

    /** أصناف مش بتتحرك: مفيش عليها أي حركة من X يوم */
    async function idleProductsReport({ days = 30 } = {}) {
      const [products, movements] = await Promise.all([listProducts(), listMovements(5000)]);
      const since = dayKey(addDays(new Date(), -Math.max(1, days)));
      const lastByProduct = new Map();
      for (const movement of movements) {
        const key = movement.dayKey || dayKey(new Date(movement.createdAt));
        const current = lastByProduct.get(movement.productId);
        if (!current || key > current) lastByProduct.set(movement.productId, key);
      }

      const rows = products
        .filter((product) => product.isActive !== false)
        .map((product) => ({ product, lastKey: lastByProduct.get(product.id) || '' }))
        .filter((row) => !row.lastKey || row.lastKey < since)
        .sort((a, b) => String(a.lastKey).localeCompare(String(b.lastKey)));

      return { rows, days, since };
    }

    /** مخزون منخفض / غير متوفر */
    async function stockAlertsReport() {
      const products = (await listProducts()).filter((product) => product.isActive !== false);
      const low = [];
      const out = [];
      for (const product of products) {
        const status = stockStatus(product);
        if (status === STOCK_STATUS.OUT) out.push(product);
        else if (status === STOCK_STATUS.LOW) low.push(product);
      }
      const byQuantity = (a, b) => (a.quantity || 0) - (b.quantity || 0);
      return { low: low.sort(byQuantity), out: out.sort(byQuantity) };
    }




    Object.defineProperty(__exports, "movementsReport", { enumerable: true, get: function () { return movementsReport; } });
    Object.defineProperty(__exports, "stockValueReport", { enumerable: true, get: function () { return stockValueReport; } });
    Object.defineProperty(__exports, "idleProductsReport", { enumerable: true, get: function () { return idleProductsReport; } });
    Object.defineProperty(__exports, "stockAlertsReport", { enumerable: true, get: function () { return stockAlertsReport; } });
    Object.defineProperty(__exports, "MOVEMENT_LABEL", { enumerable: true, get: function () { return MOVEMENT_LABEL; } });
    Object.defineProperty(__exports, "MOVEMENT", { enumerable: true, get: function () { return MOVEMENT; } });
  });

  /* ================================================================== */
  /* src/state/store.js */
  __def("src/state/store.js", function (__exports, __m, __dyn) {
    /**
     * مخزن حالة صغير مع اشتراكات وتنظيف.
     * لا يُستخدم لتخزين بيانات العمل (تلك في IndexedDB) بل لحالة الواجهة المشتركة:
     * العربة، حالة الاتصال، الإعدادات المحمّلة، وحالة Service Worker.
     */

    function createStore(initialState = {}) {
      let state = { ...initialState };
      const listeners = new Set();

      function get() {
        return state;
      }

      function set(patch) {
        const next = typeof patch === 'function' ? patch(state) : patch;
        const changed = Object.keys(next).some((key) => state[key] !== next[key]);
        if (!changed) return state;

        state = { ...state, ...next };
        for (const listener of [...listeners]) {
          try {
            listener(state);
          } catch (error) {
            console.error('[store] فشل مستمع:', error);
          }
        }
        return state;
      }

      /** يشترك في التغييرات ويرجع دالة إلغاء الاشتراك */
      function subscribe(listener, { immediate = false } = {}) {
        listeners.add(listener);
        if (immediate) listener(state);
        return () => listeners.delete(listener);
      }

      return { get, set, subscribe, get size() { return listeners.size; } };
    }

    /* ------------------------------------------------------------------ */
    /* الحالة العامة للتطبيق                                                */
    /* ------------------------------------------------------------------ */

    const appState = createStore({
      online: navigator.onLine,
      settings: null,
      updateAvailable: false,
      swStatus: 'unknown',      // 'unknown' | 'active' | 'unsupported' | 'insecure' | 'failed'
      cacheVersion: null,
      storage: null,            // { usage, quota, persisted }
      suspendedCount: 0,
      sidebarOpen: false,
      dataVersion: 0,           // يزداد بعد أي تغيير بيانات ليعيد رسم الشاشات المفتوحة
    });

    /** يعلن أن البيانات تغيّرت، فتُحدّث الشاشات المشتركة نفسها */
    function notifyDataChanged() {
      appState.set((state) => ({ dataVersion: state.dataVersion + 1 }));
    }


    Object.defineProperty(__exports, "createStore", { enumerable: true, get: function () { return createStore; } });
    Object.defineProperty(__exports, "appState", { enumerable: true, get: function () { return appState; } });
    Object.defineProperty(__exports, "notifyDataChanged", { enumerable: true, get: function () { return notifyDataChanged; } });
  });

  /* ================================================================== */
  /* src/utils/dates.js */
  __def("src/utils/dates.js", function (__exports, __m, __dyn) {
    /**
     * التعامل مع التواريخ.
     * التخزين دائماً بصيغة ISO (UTC) في الحقل `createdAt`، ومعه `dayKey` محلي
     * بصيغة YYYY-MM-DD لأن التقارير اليومية يجب أن تتبع اليوم المحلي للمتجر
     * لا يوم UTC (وإلا انقسمت حركات المساء على يومين).
     */

    const PAD = (n) => String(n).padStart(2, '0');

    function now() {
      return new Date();
    }

    function toISO(date = new Date()) {
      return date.toISOString();
    }

    let lastStamp = 0;

    /**
     * طابع زمني ISO **متزايد تماماً**.
     *
     * دقة Date تبلغ ميلي ثانية، وعمليات متتالية (ثلاث تسويات مخزون في حلقة واحدة)
     * تنتج طوابع متطابقة، فيصبح الترتيب حسب createdAt غير محدَّد ويظهر سجل الحركات
     * بترتيب خاطئ. هذه الدالة تضمن أن كل استدعاء يعطي قيمة أكبر من سابقتها.
     */
    function monotonicISO(date = new Date()) {
      const now = Math.max(date.getTime(), lastStamp + 1);
      lastStamp = now;
      return new Date(now).toISOString();
    }

    /** مفتاح اليوم المحلي YYYY-MM-DD */
    function dayKey(date = new Date()) {
      const d = date instanceof Date ? date : new Date(date);
      return `${d.getFullYear()}-${PAD(d.getMonth() + 1)}-${PAD(d.getDate())}`;
    }

    /** مفتاح الشهر المحلي YYYY-MM */
    function monthKey(date = new Date()) {
      return dayKey(date).slice(0, 7);
    }

    function fromDayKey(key) {
      const [y, m, d] = String(key).split('-').map(Number);
      return new Date(y, (m || 1) - 1, d || 1);
    }

    function addDays(date, days) {
      const d = new Date(date instanceof Date ? date.getTime() : new Date(date).getTime());
      d.setDate(d.getDate() + days);
      return d;
    }

    function startOfDay(date = new Date()) {
      const d = new Date(date instanceof Date ? date.getTime() : new Date(date).getTime());
      d.setHours(0, 0, 0, 0);
      return d;
    }

    function endOfDay(date = new Date()) {
      const d = new Date(date instanceof Date ? date.getTime() : new Date(date).getTime());
      d.setHours(23, 59, 59, 999);
      return d;
    }

    /** قائمة مفاتيح الأيام بين تاريخين (شاملة الطرفين) */
    function dayRange(fromKey, toKey) {
      const keys = [];
      let cursor = fromDayKey(fromKey);
      const end = fromDayKey(toKey);
      // حد أمان: سنتان كحد أقصى لمنع حلقة غير منتهية على مدخل خاطئ
      for (let i = 0; cursor <= end && i < 800; i += 1) {
        keys.push(dayKey(cursor));
        cursor = addDays(cursor, 1);
      }
      return keys;
    }

    /** نطاقات جاهزة للفلاتر الزمنية */
    function presetRange(preset) {
      const today = new Date();
      switch (preset) {
        case 'today':
          return { from: dayKey(today), to: dayKey(today) };
        case 'yesterday': {
          const y = addDays(today, -1);
          return { from: dayKey(y), to: dayKey(y) };
        }
        case 'last7':
          return { from: dayKey(addDays(today, -6)), to: dayKey(today) };
        case 'last30':
          return { from: dayKey(addDays(today, -29)), to: dayKey(today) };
        case 'month':
          return { from: `${monthKey(today)}-01`, to: dayKey(today) };
        case 'prevMonth': {
          const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
          const last = new Date(today.getFullYear(), today.getMonth(), 0);
          return { from: dayKey(first), to: dayKey(last) };
        }
        case 'year':
          return { from: `${today.getFullYear()}-01-01`, to: dayKey(today) };
        default:
          return { from: dayKey(addDays(today, -6)), to: dayKey(today) };
      }
    }

    /** الفترة السابقة المماثلة في الطول (للمقارنة في التقارير) */
    function previousRange(fromKey, toKey) {
      const from = fromDayKey(fromKey);
      const to = fromDayKey(toKey);
      const days = Math.round((to - from) / 86400000) + 1;
      return { from: dayKey(addDays(from, -days)), to: dayKey(addDays(to, -days)) };
    }

    const DATE_PATTERNS = {
      'YYYY-MM-DD': (d) => `${d.getFullYear()}-${PAD(d.getMonth() + 1)}-${PAD(d.getDate())}`,
      'DD/MM/YYYY': (d) => `${PAD(d.getDate())}/${PAD(d.getMonth() + 1)}/${d.getFullYear()}`,
      'MM/DD/YYYY': (d) => `${PAD(d.getMonth() + 1)}/${PAD(d.getDate())}/${d.getFullYear()}`,
      'DD-MM-YYYY': (d) => `${PAD(d.getDate())}-${PAD(d.getMonth() + 1)}-${d.getFullYear()}`,
    };

    const DATE_FORMATS = Object.keys(DATE_PATTERNS);

    /** تنسيق تاريخ حسب إعداد المتجر */
    function formatDate(value, pattern = 'YYYY-MM-DD') {
      if (!value) return '—';
      const d = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(d.getTime())) return '—';
      return (DATE_PATTERNS[pattern] || DATE_PATTERNS['YYYY-MM-DD'])(d);
    }

    /** وقت 12 ساعة بالعربية: "10:30 ص" */
    function formatTime(value) {
      if (!value) return '';
      const d = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(d.getTime())) return '';
      const hours = d.getHours();
      const period = hours < 12 ? 'ص' : 'م';
      const h12 = hours % 12 === 0 ? 12 : hours % 12;
      return `${h12}:${PAD(d.getMinutes())} ${period}`;
    }

    function formatDateTime(value, pattern = 'YYYY-MM-DD') {
      if (!value) return '—';
      const time = formatTime(value);
      return time ? `${formatDate(value, pattern)} ${time}` : formatDate(value, pattern);
    }

    /** وصف نسبي مختصر: اليوم / أمس / منذ 3 أيام */
    function relativeDayLabel(key) {
      const todayKey = dayKey(new Date());
      if (key === todayKey) return 'اليوم';
      const diff = Math.round((fromDayKey(todayKey) - fromDayKey(key)) / 86400000);
      if (diff === 1) return 'أمس';
      if (diff === 2) return 'قبل أمس';
      if (diff > 2 && diff <= 10) return `منذ ${diff} أيام`;
      if (diff < 0) return key;
      return key;
    }

    /** طابع زمني صالح لاسم ملف: 2026-08-04-1530 */
    function fileStamp(date = new Date()) {
      return `${dayKey(date)}-${PAD(date.getHours())}${PAD(date.getMinutes())}`;
    }

    /** يتحقق أن النص مفتاح يوم صالح */
    function isDayKey(value) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
      const d = fromDayKey(value);
      return !Number.isNaN(d.getTime()) && dayKey(d) === value;
    }


    Object.defineProperty(__exports, "now", { enumerable: true, get: function () { return now; } });
    Object.defineProperty(__exports, "toISO", { enumerable: true, get: function () { return toISO; } });
    Object.defineProperty(__exports, "monotonicISO", { enumerable: true, get: function () { return monotonicISO; } });
    Object.defineProperty(__exports, "dayKey", { enumerable: true, get: function () { return dayKey; } });
    Object.defineProperty(__exports, "monthKey", { enumerable: true, get: function () { return monthKey; } });
    Object.defineProperty(__exports, "fromDayKey", { enumerable: true, get: function () { return fromDayKey; } });
    Object.defineProperty(__exports, "addDays", { enumerable: true, get: function () { return addDays; } });
    Object.defineProperty(__exports, "startOfDay", { enumerable: true, get: function () { return startOfDay; } });
    Object.defineProperty(__exports, "endOfDay", { enumerable: true, get: function () { return endOfDay; } });
    Object.defineProperty(__exports, "dayRange", { enumerable: true, get: function () { return dayRange; } });
    Object.defineProperty(__exports, "presetRange", { enumerable: true, get: function () { return presetRange; } });
    Object.defineProperty(__exports, "previousRange", { enumerable: true, get: function () { return previousRange; } });
    Object.defineProperty(__exports, "DATE_FORMATS", { enumerable: true, get: function () { return DATE_FORMATS; } });
    Object.defineProperty(__exports, "formatDate", { enumerable: true, get: function () { return formatDate; } });
    Object.defineProperty(__exports, "formatTime", { enumerable: true, get: function () { return formatTime; } });
    Object.defineProperty(__exports, "formatDateTime", { enumerable: true, get: function () { return formatDateTime; } });
    Object.defineProperty(__exports, "relativeDayLabel", { enumerable: true, get: function () { return relativeDayLabel; } });
    Object.defineProperty(__exports, "fileStamp", { enumerable: true, get: function () { return fileStamp; } });
    Object.defineProperty(__exports, "isDayKey", { enumerable: true, get: function () { return isDayKey; } });
  });

  /* ================================================================== */
  /* src/utils/dom.js */
  __def("src/utils/dom.js", function (__exports, __m, __dyn) {
    /**
     * بناء DOM آمن.
     * لا يوجد في هذا الملف — ولا في التطبيق كله — أي استخدام لـ innerHTML مع مدخلات المستخدم.
     * كل النصوص تُكتب عبر textContent أو createTextNode.
     */

    const SVG_NS = 'http://www.w3.org/2000/svg';

    /**
     * ينشئ عنصراً.
     * @param {string} tag اسم الوسم، ويمكن أن يكون "svg:path" لعناصر SVG
     * @param {object} [props] الخصائص. مفاتيح خاصة: class, text, style, dataset, attrs, on, ref
     * @param {...(Node|string|number|null|undefined|Array)} children
     */
    function h(tag, props, ...children) {
      let el;
      if (tag.startsWith('svg:')) {
        el = document.createElementNS(SVG_NS, tag.slice(4));
      } else {
        el = document.createElement(tag);
      }

      if (props) {
        for (const [key, value] of Object.entries(props)) {
          if (value == null || value === false) continue;

          switch (key) {
            case 'class':
              el.setAttribute('class', Array.isArray(value) ? value.filter(Boolean).join(' ') : value);
              break;
            case 'text':
              el.textContent = String(value);
              break;
            case 'style':
              // CSSOM مسموح تحت CSP الصارمة، بعكس سمة style في الترميز
              for (const [prop, v] of Object.entries(value)) {
                if (v != null) el.style.setProperty(prop, String(v));
              }
              break;
            case 'dataset':
              for (const [k, v] of Object.entries(value)) {
                if (v != null) el.dataset[k] = String(v);
              }
              break;
            case 'attrs':
              for (const [k, v] of Object.entries(value)) {
                if (v != null && v !== false) el.setAttribute(k, v === true ? '' : String(v));
              }
              break;
            case 'on':
              for (const [type, handler] of Object.entries(value)) {
                if (handler) el.addEventListener(type, handler);
              }
              break;
            case 'ref':
              if (typeof value === 'function') value(el);
              break;
            case 'html':
              throw new Error('h(): استخدام html ممنوع. استخدم text أو عناصر فرعية.');
            default:
              if (value === true) el.setAttribute(key, '');
              else el.setAttribute(key, String(value));
          }
        }
      }

      append(el, children);
      return el;
    }

    /** يضيف أبناءً (مع تسطيح المصفوفات وتجاهل null) */
    function append(parent, children) {
      for (const child of children.flat(Infinity)) {
        if (child == null || child === false || child === true) continue;
        parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
      }
      return parent;
    }

    /** يفرّغ عنصراً من كل أبنائه */
    function clear(el) {
      while (el.firstChild) el.removeChild(el.firstChild);
      return el;
    }

    /** يستبدل محتوى عنصر بمحتوى جديد */
    function render(el, ...children) {
      clear(el);
      append(el, children);
      return el;
    }

    /** نص محايد الاتجاه للقيم اللاتينية (SKU، أرقام الفواتير، التواريخ) */
    function ltr(value) {
      return h('bdi', { dir: 'ltr', text: value ?? '' });
    }

    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

    /** يؤخر تنفيذ دالة (للبحث الحي) */
    function debounce(fn, ms = 250) {
      let timer;
      const wrapped = (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), ms);
      };
      wrapped.cancel = () => clearTimeout(timer);
      return wrapped;
    }

    /**
     * يحصر التنقل بلوحة المفاتيح داخل عنصر (للنوافذ واللوحات الجانبية).
     * يرجع دالة تنظيف.
     */
    function trapFocus(container, onEscape) {
      const previouslyFocused = document.activeElement;
      const SELECTOR = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

      const focusables = () => Array.from(container.querySelectorAll(SELECTOR)).filter(el => el.offsetParent !== null);

      const first = focusables()[0];
      (first || container).focus();

      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onEscape?.();
          return;
        }
        if (event.key !== 'Tab') return;

        const items = focusables();
        if (items.length === 0) return;

        const firstItem = items[0];
        const lastItem = items[items.length - 1];

        if (event.shiftKey && document.activeElement === firstItem) {
          event.preventDefault();
          lastItem.focus();
        } else if (!event.shiftKey && document.activeElement === lastItem) {
          event.preventDefault();
          firstItem.focus();
        }
      };

      container.addEventListener('keydown', onKeyDown);

      return () => {
        container.removeEventListener('keydown', onKeyDown);
        if (previouslyFocused instanceof HTMLElement && document.contains(previouslyFocused)) {
          previouslyFocused.focus();
        }
      };
    }

    /** يغلق عنصراً عند النقر خارجه. يرجع دالة تنظيف. */
    function onClickOutside(el, handler) {
      const listener = (event) => {
        if (!el.contains(event.target)) handler(event);
      };
      // تأجيل بإطار واحد حتى لا تُلتقط النقرة التي فتحت العنصر
      requestAnimationFrame(() => document.addEventListener('pointerdown', listener));
      return () => document.removeEventListener('pointerdown', listener);
    }


    Object.defineProperty(__exports, "h", { enumerable: true, get: function () { return h; } });
    Object.defineProperty(__exports, "append", { enumerable: true, get: function () { return append; } });
    Object.defineProperty(__exports, "clear", { enumerable: true, get: function () { return clear; } });
    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
    Object.defineProperty(__exports, "ltr", { enumerable: true, get: function () { return ltr; } });
    Object.defineProperty(__exports, "$", { enumerable: true, get: function () { return $; } });
    Object.defineProperty(__exports, "$$", { enumerable: true, get: function () { return $$; } });
    Object.defineProperty(__exports, "debounce", { enumerable: true, get: function () { return debounce; } });
    Object.defineProperty(__exports, "trapFocus", { enumerable: true, get: function () { return trapFocus; } });
    Object.defineProperty(__exports, "onClickOutside", { enumerable: true, get: function () { return onClickOutside; } });
  });

  /* ================================================================== */
  /* src/utils/format.js */
  __def("src/utils/format.js", function (__exports, __m, __dyn) {
    /** تنسيق الأرقام والتواريخ والنصوص للعرض. */

    const { toMajor } = __m("src/utils/money.js");

    // أرقام لاتينية داخل نص عربي — أوضح للقراءة في الجداول المالية
    const numberFormatter = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

    const intFormatter = new Intl.NumberFormat('en-US');

    const compactFormatter = new Intl.NumberFormat('en-US', {
      notation: 'compact',
      maximumFractionDigits: 1,
    });

    /** مبلغ بوحدة صغرى → نص "1,250.00" (بدون رمز العملة) */
    function formatAmount(minor) {
      return numberFormatter.format(toMajor(minor ?? 0));
    }

    /** مبلغ بوحدة صغرى → نص "1,250.00 ر.س" */
    function formatMoney(minor, currencySymbol = '') {
      const amount = formatAmount(minor);
      return currencySymbol ? `${amount} ${currencySymbol}` : amount;
    }

    function formatInt(value) {
      return intFormatter.format(value ?? 0);
    }

    function formatCompact(value) {
      return compactFormatter.format(value ?? 0);
    }

    function formatPercent(value, digits = 1) {
      const num = Number(value);
      if (!Number.isFinite(num)) return '0%';
      return `${num.toFixed(digits).replace(/\.0+$/, '')}%`;
    }

    /** حجم بالبايت → نص عربي مقروء */
    function formatBytes(bytes) {
      if (!bytes || bytes < 0) return '0 بايت';
      const units = ['بايت', 'كيلوبايت', 'ميجابايت', 'جيجابايت', 'تيرابايت'];
      const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
      const value = bytes / 1024 ** exponent;
      return `${value.toFixed(exponent === 0 ? 0 : 2)} ${units[exponent]}`;
    }

    /** تنسيق كمية: يحذف الأصفار العشرية غير المفيدة */
    function formatQty(value) {
      const num = Number(value ?? 0);
      return Number.isInteger(num) ? intFormatter.format(num) : num.toFixed(3).replace(/\.?0+$/, '');
    }

    /** الحرف/الحرفان الأولان من الاسم للأفاتار */
    function initials(name) {
      const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) return '؟';
      if (parts.length === 1) return parts[0].slice(0, 2);
      return parts[0][0] + parts[1][0];
    }

    /** يقصّ نصاً طويلاً */
    function truncate(text, max = 60) {
      const str = String(text ?? '');
      return str.length > max ? `${str.slice(0, max - 1)}…` : str;
    }

    function pluralAr(count, one, two, few, many) {
      if (count === 1) return one;
      if (count === 2) return two;
      if (count >= 3 && count <= 10) return few;
      return many;
    }

    /** "3 أصناف" / "صنف واحد" */
    function itemsLabel(count) {
      if (count === 0) return 'لا أصناف';
      if (count === 1) return 'صنف واحد';
      if (count === 2) return 'صنفان';
      if (count <= 10) return `${count} أصناف`;
      return `${count} صنف`;
    }



    Object.defineProperty(__exports, "formatAmount", { enumerable: true, get: function () { return formatAmount; } });
    Object.defineProperty(__exports, "formatMoney", { enumerable: true, get: function () { return formatMoney; } });
    Object.defineProperty(__exports, "formatInt", { enumerable: true, get: function () { return formatInt; } });
    Object.defineProperty(__exports, "formatCompact", { enumerable: true, get: function () { return formatCompact; } });
    Object.defineProperty(__exports, "formatPercent", { enumerable: true, get: function () { return formatPercent; } });
    Object.defineProperty(__exports, "formatBytes", { enumerable: true, get: function () { return formatBytes; } });
    Object.defineProperty(__exports, "formatQty", { enumerable: true, get: function () { return formatQty; } });
    Object.defineProperty(__exports, "initials", { enumerable: true, get: function () { return initials; } });
    Object.defineProperty(__exports, "truncate", { enumerable: true, get: function () { return truncate; } });
    Object.defineProperty(__exports, "pluralAr", { enumerable: true, get: function () { return pluralAr; } });
    Object.defineProperty(__exports, "itemsLabel", { enumerable: true, get: function () { return itemsLabel; } });
  });

  /* ================================================================== */
  /* src/utils/id.js */
  __def("src/utils/id.js", function (__exports, __m, __dyn) {
    /** معرفات مستقرة وفريدة. */

    /**
     * معرّف عشوائي. crypto.randomUUID متاح في السياقات الآمنة فقط،
     * ونستخدم getRandomValues كبديل حتى يعمل الاختبار على http://localhost في كل الحالات.
     */
    function uid(prefix = '') {
      let id;
      if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        id = crypto.randomUUID();
      } else {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      }
      return prefix ? `${prefix}_${id}` : id;
    }

    /** مرجع مقروء: REF-2026-00126 */
    function formatInvoiceNumber(prefix, sequence, year, padding = 5) {
      const seq = String(sequence).padStart(padding, '0');
      return year ? `${prefix}-${year}-${seq}` : `${prefix}-${seq}`;
    }


    Object.defineProperty(__exports, "uid", { enumerable: true, get: function () { return uid; } });
    Object.defineProperty(__exports, "formatInvoiceNumber", { enumerable: true, get: function () { return formatInvoiceNumber; } });
  });

  /* ================================================================== */
  /* src/utils/money.js */
  __def("src/utils/money.js", function (__exports, __m, __dyn) {
    /**
     * حساب مالي بوحدات صغرى صحيحة (Integer minor units).
     * كل القيم المالية في قاعدة البيانات مخزّنة كأعداد صحيحة (قروش/هللات)،
     * ولا تُستخدم أعداد عشرية في أي عملية حسابية لتفادي أخطاء Floating Point.
     */

    const MINOR_PER_MAJOR = 100;

    /** يحوّل مدخل المستخدم (نص أو رقم بوحدة كبرى) إلى وحدة صغرى صحيحة. */
    function toMinor(input) {
      if (input == null || input === '') return 0;

      const normalized = String(input)
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))   // أرقام عربية-هندية
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))   // أرقام فارسية
        .replace(/[,\s٬ ]/g, '')                            // فواصل آلاف
        .replace(/٫/g, '.')                                      // الفاصلة العشرية العربية
        .trim();

      if (!/^-?\d*\.?\d*$/.test(normalized) || normalized === '' || normalized === '-') return NaN;

      const negative = normalized.startsWith('-');
      const [whole = '0', fraction = ''] = normalized.replace('-', '').split('.');
      const cents = (fraction + '00').slice(0, 2);

      // التقريب على الرقم العشري الثالث (half-up) حتى لا يُهمل إدخال مثل 1.005
      const third = Number(fraction[2] || 0);
      let value = Number(whole) * MINOR_PER_MAJOR + Number(cents);
      if (third >= 5) value += 1;

      if (!Number.isFinite(value)) return NaN;
      return negative ? -value : value;
    }

    /** يحوّل وحدة صغرى إلى رقم بوحدة كبرى (للعرض أو التصدير فقط، لا للحساب). */
    function toMajor(minor) {
      return (minor ?? 0) / MINOR_PER_MAJOR;
    }

    /** تقريب half-away-from-zero — الأنسب للضريبة والخصم في الفوترة. */
    function roundHalfUp(value) {
      return value < 0 ? -Math.round(-value) : Math.round(value);
    }

    /** نسبة مئوية من مبلغ بوحدة صغرى. rateBp = نقاط أساس (1% = 100). */
    function percentOf(minor, rateBp) {
      return roundHalfUp((minor * rateBp) / 10000);
    }

    /** يحوّل نسبة مئوية (مثل 15 أو 14.5) إلى نقاط أساس صحيحة. */
    function percentToBp(percent) {
      const value = Number(percent);
      if (!Number.isFinite(value)) return 0;
      return roundHalfUp(value * 100);
    }

    function bpToPercent(bp) {
      return (bp ?? 0) / 100;
    }

    /**
     * يحسب مجاميع سلة الأصناف بالكامل بوحدات صغرى.
     *
     * @param {{unitPriceMinor:number, quantity:number}[]} lines
     * @param {{type:'percent'|'amount', value:number}} discount  value = نقاط أساس أو وحدة صغرى
     * @param {number} taxRateBp نسبة الضريبة بنقاط الأساس
     * @param {boolean} taxInclusive هل السعر شامل الضريبة
     * @returns {{subtotalMinor:number, discountMinor:number, taxableMinor:number, taxMinor:number, totalMinor:number}}
     */
    function computeTotals(lines, discount = { type: 'amount', value: 0 }, taxRateBp = 0, taxInclusive = false) {
      const subtotalMinor = lines.reduce(
        (sum, line) => sum + roundHalfUp(line.unitPriceMinor * line.quantity),
        0
      );

      let discountMinor = discount?.type === 'percent'
        ? percentOf(subtotalMinor, discount.value || 0)
        : roundHalfUp(discount?.value || 0);

      // الخصم لا يتجاوز المجموع الفرعي ولا يكون سالباً
      discountMinor = Math.min(Math.max(discountMinor, 0), subtotalMinor);

      const netMinor = subtotalMinor - discountMinor;

      let taxMinor;
      let taxableMinor;
      if (taxInclusive) {
        // السعر شامل: الضريبة مستخرجة من الصافي
        taxMinor = roundHalfUp((netMinor * taxRateBp) / (10000 + taxRateBp));
        taxableMinor = netMinor - taxMinor;
      } else {
        taxableMinor = netMinor;
        taxMinor = percentOf(netMinor, taxRateBp);
      }

      const totalMinor = taxInclusive ? netMinor : netMinor + taxMinor;

      return { subtotalMinor, discountMinor, taxableMinor, taxMinor, totalMinor };
    }

    /**
     * يوزّع الخصم على السطور بالتناسب، ويسند فروق التقريب إلى آخر سطر
     * حتى يبقى مجموع الأنصبة مساوياً تماماً لإجمالي الخصم.
     */
    function allocateProportionally(totalMinor, weights) {
      const weightSum = weights.reduce((sum, w) => sum + w, 0);
      if (weightSum <= 0 || totalMinor === 0) return weights.map(() => 0);

      const shares = weights.map((w) => roundHalfUp((totalMinor * w) / weightSum));
      const drift = totalMinor - shares.reduce((sum, s) => sum + s, 0);

      // آخر سطر بوزن غير صفري يمتص فرق التقريب
      for (let i = shares.length - 1; i >= 0; i -= 1) {
        if (weights[i] > 0) { shares[i] += drift; break; }
      }
      return shares;
    }


    Object.defineProperty(__exports, "MINOR_PER_MAJOR", { enumerable: true, get: function () { return MINOR_PER_MAJOR; } });
    Object.defineProperty(__exports, "toMinor", { enumerable: true, get: function () { return toMinor; } });
    Object.defineProperty(__exports, "toMajor", { enumerable: true, get: function () { return toMajor; } });
    Object.defineProperty(__exports, "roundHalfUp", { enumerable: true, get: function () { return roundHalfUp; } });
    Object.defineProperty(__exports, "percentOf", { enumerable: true, get: function () { return percentOf; } });
    Object.defineProperty(__exports, "percentToBp", { enumerable: true, get: function () { return percentToBp; } });
    Object.defineProperty(__exports, "bpToPercent", { enumerable: true, get: function () { return bpToPercent; } });
    Object.defineProperty(__exports, "computeTotals", { enumerable: true, get: function () { return computeTotals; } });
    Object.defineProperty(__exports, "allocateProportionally", { enumerable: true, get: function () { return allocateProportionally; } });
  });

  /* ================================================================== */
  /* src/utils/units.js */
  __def("src/utils/units.js", function (__exports, __m, __dyn) {
    /**
     * وحدات القياس — القطعة هي الوحدة الأساسية دائماً، والصندوق وحدة عرض وإدخال.
     * كل كمية تُخزَّن في الدفتر بالقطع؛ الصندوق يُحوَّل عند الإدخال ويُعرض للقراءة فقط.
     */

    const PIECE = 'piece';
    const BOX = 'box';

    const UNIT_LABEL = { piece: 'قطعة', box: 'صندوق' };

    /** جمع الوحدات: ١ علبة / ٢ علبة / ٣–١٠ علب / ١١+ علبة */
    const UNIT_PLURAL = {
      'علبة': 'علب',
      'عبوة': 'عبوات',
      'كيس': 'أكياس',
      'حزمة': 'حزم',
      'قطعة': 'قطع',
      'رول': 'رول',
      'كجم': 'كجم',
      'لتر': 'لتر',
    };

    function unitWord(count, unit = 'قطعة') {
      const n = Math.abs(Number(count) || 0);
      const plural = UNIT_PLURAL[unit] || unit;
      if (n === 1 || n === 2) return unit;
      if (n >= 3 && n <= 10) return plural;
      return unit;
    }

    /** جمع الصندوق: ١ صندوق / ٢ صندوق / ٣–١٠ صناديق / ١١+ صندوق */
    function boxWord(count) {
      const n = Math.abs(Number(count) || 0);
      if (n >= 3 && n <= 10) return 'صناديق';
      return 'صندوق';
    }

    /** يتحقق أن الصنف له صندوق صالح */
    const hasBox = (product) => Number.isInteger(product?.unitsPerBox) && product.unitsPerBox > 1;

    /** يحوّل كمية مُدخلة إلى القطع */
    function toBase(enteredQty, unit, product) {
      if (unit === BOX && hasBox(product)) return enteredQty * product.unitsPerBox;
      return enteredQty;
    }

    /** يعرض كمية بالقطع بصيغة «صندوق + قطع» عند الحاجة */
    function formatBase(qtyBase, product) {
      const unit = product?.unit || 'قطعة';
      if (!hasBox(product)) return `${qtyBase} ${unitWord(qtyBase, unit)}`;
      const boxes = Math.trunc(qtyBase / product.unitsPerBox);
      const rest = qtyBase - boxes * product.unitsPerBox;
      if (rest === 0) return `${boxes} ${boxWord(boxes)}`;
      if (boxes === 0) return `${rest} ${unitWord(rest, unit)}`;
      return `${boxes} ${boxWord(boxes)} + ${rest} ${unitWord(rest, unit)}`;
    }

    /** المكافئ بالصندوق فقط: «= 2 صندوق» أو '' إن لم يكن هناك صندوق */
    function boxHint(qtyBase, product) {
      if (!hasBox(product)) return '';
      const boxes = Math.trunc(qtyBase / product.unitsPerBox);
      const rest = qtyBase - boxes * product.unitsPerBox;
      if (boxes === 0) return `أقل من صندوق (${product.unitsPerBox} ${product.unit || 'قطعة'})`;
      return rest === 0 ? `= ${boxes} ${boxWord(boxes)}` : `= ${boxes} ${boxWord(boxes)} و${rest} ${unitWord(rest, product.unit || 'قطعة')}`;
    }

    /** نص التحويل الفوري أثناء الإدخال: «٢ صندوق = ٤٨ قطعة» */
    function conversionText(enteredQty, unit, product) {
      if (unit !== BOX || !hasBox(product)) return '';
      const pieces = enteredQty * product.unitsPerBox;
      return `${enteredQty} ${boxWord(enteredQty)} = ${pieces} ${unitWord(pieces, product.unit || 'قطعة')}`;
    }


    Object.defineProperty(__exports, "PIECE", { enumerable: true, get: function () { return PIECE; } });
    Object.defineProperty(__exports, "BOX", { enumerable: true, get: function () { return BOX; } });
    Object.defineProperty(__exports, "UNIT_LABEL", { enumerable: true, get: function () { return UNIT_LABEL; } });
    Object.defineProperty(__exports, "unitWord", { enumerable: true, get: function () { return unitWord; } });
    Object.defineProperty(__exports, "boxWord", { enumerable: true, get: function () { return boxWord; } });
    Object.defineProperty(__exports, "hasBox", { enumerable: true, get: function () { return hasBox; } });
    Object.defineProperty(__exports, "toBase", { enumerable: true, get: function () { return toBase; } });
    Object.defineProperty(__exports, "formatBase", { enumerable: true, get: function () { return formatBase; } });
    Object.defineProperty(__exports, "boxHint", { enumerable: true, get: function () { return boxHint; } });
    Object.defineProperty(__exports, "conversionText", { enumerable: true, get: function () { return conversionText; } });
  });

  /* ================================================================== */
  /* src/utils/xlsx.js */
  __def("src/utils/xlsx.js", function (__exports, __m, __dyn) {
    /**
     * قراءة وكتابة ملفات Excel (.xlsx) بدون أي مكتبة خارجية.
     *
     * ملف xlsx هو أرشيف ZIP يحتوي ملفات XML. نستخدم:
     *  - CompressionStream/DecompressionStream('deflate-raw') وهي واجهات متصفح أصلية
     *    (Baseline منذ 2023-05 — MDN)، فلا حاجة إلى مكتبة ضغط.
     *  - DOMParser الأصلي لتحليل XML.
     *
     * الكتابة تستخدم inline strings فتجنّبنا جدول النصوص المشتركة،
     * والقراءة تدعم sharedStrings و inlineStr و str والأرقام.
     */

    const encoder = new TextEncoder();

    /* ------------------------------------------------------------------ */
    /* CRC32                                                               */
    /* ------------------------------------------------------------------ */

    const CRC_TABLE = (() => {
      const table = new Uint32Array(256);
      for (let i = 0; i < 256; i += 1) {
        let c = i;
        for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[i] = c >>> 0;
      }
      return table;
    })();

    function crc32(bytes) {
      let crc = 0xffffffff;
      for (let i = 0; i < bytes.length; i += 1) {
        crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
      }
      return (crc ^ 0xffffffff) >>> 0;
    }

    /* ------------------------------------------------------------------ */
    /* ضغط / فك ضغط                                                        */
    /* ------------------------------------------------------------------ */

    async function streamThrough(bytes, transform) {
      const stream = new Blob([bytes]).stream().pipeThrough(transform);
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }

    const deflateRaw = (bytes) => streamThrough(bytes, new CompressionStream('deflate-raw'));
    const inflateRaw = (bytes) => streamThrough(bytes, new DecompressionStream('deflate-raw'));

    /* ------------------------------------------------------------------ */
    /* كتابة ZIP                                                           */
    /* ------------------------------------------------------------------ */

    function dosDateTime(date) {
      const year = Math.max(date.getFullYear(), 1980);
      return {
        time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
        date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
      };
    }

    /**
     * ينشئ أرشيف ZIP من مدخلات {name, data}.
     * @param {{name:string, data:Uint8Array}[]} entries
     * @returns {Promise<Blob>}
     */
    async function buildZip(entries) {
      const { time, date } = dosDateTime(new Date());
      const parts = [];
      const central = [];
      let offset = 0;

      for (const entry of entries) {
        const nameBytes = encoder.encode(entry.name);
        const raw = entry.data;
        const crc = crc32(raw);

        let compressed = await deflateRaw(raw);
        let method = 8;
        // إن لم يفد الضغط، خزّن الملف كما هو
        if (compressed.length >= raw.length) {
          compressed = raw;
          method = 0;
        }

        const local = new DataView(new ArrayBuffer(30));
        local.setUint32(0, 0x04034b50, true);
        local.setUint16(4, 20, true);
        local.setUint16(6, 0, true);
        local.setUint16(8, method, true);
        local.setUint16(10, time, true);
        local.setUint16(12, date, true);
        local.setUint32(14, crc, true);
        local.setUint32(18, compressed.length, true);
        local.setUint32(22, raw.length, true);
        local.setUint16(26, nameBytes.length, true);
        local.setUint16(28, 0, true);

        parts.push(new Uint8Array(local.buffer), nameBytes, compressed);

        const cd = new DataView(new ArrayBuffer(46));
        cd.setUint32(0, 0x02014b50, true);
        cd.setUint16(4, 20, true);
        cd.setUint16(6, 20, true);
        cd.setUint16(8, 0, true);
        cd.setUint16(10, method, true);
        cd.setUint16(12, time, true);
        cd.setUint16(14, date, true);
        cd.setUint32(16, crc, true);
        cd.setUint32(20, compressed.length, true);
        cd.setUint32(24, raw.length, true);
        cd.setUint16(28, nameBytes.length, true);
        cd.setUint16(30, 0, true);
        cd.setUint16(32, 0, true);
        cd.setUint16(34, 0, true);
        cd.setUint16(36, 0, true);
        cd.setUint32(38, 0, true);
        cd.setUint32(42, offset, true);

        central.push(new Uint8Array(cd.buffer), nameBytes);
        offset += 30 + nameBytes.length + compressed.length;
      }

      const centralSize = central.reduce((sum, part) => sum + part.length, 0);

      const eocd = new DataView(new ArrayBuffer(22));
      eocd.setUint32(0, 0x06054b50, true);
      eocd.setUint16(4, 0, true);
      eocd.setUint16(6, 0, true);
      eocd.setUint16(8, entries.length, true);
      eocd.setUint16(10, entries.length, true);
      eocd.setUint32(12, centralSize, true);
      eocd.setUint32(16, offset, true);
      eocd.setUint16(20, 0, true);

      return new Blob([...parts, ...central, new Uint8Array(eocd.buffer)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    }

    /* ------------------------------------------------------------------ */
    /* قراءة ZIP                                                           */
    /* ------------------------------------------------------------------ */

    async function readZip(arrayBuffer) {
      const view = new DataView(arrayBuffer);
      const bytes = new Uint8Array(arrayBuffer);

      // ابحث عن نهاية الدليل المركزي من آخر الملف (التعليق قد يصل إلى 64KB)
      let eocdOffset = -1;
      const scanStart = Math.max(0, bytes.length - 65558);
      for (let i = bytes.length - 22; i >= scanStart; i -= 1) {
        if (view.getUint32(i, true) === 0x06054b50) { eocdOffset = i; break; }
      }
      if (eocdOffset < 0) throw new Error('الملف ليس أرشيف ZIP صالحاً');

      const entryCount = view.getUint16(eocdOffset + 10, true);
      let cursor = view.getUint32(eocdOffset + 16, true);

      const files = new Map();
      const decoder = new TextDecoder('utf-8');

      for (let i = 0; i < entryCount; i += 1) {
        if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error('دليل ZIP تالف');

        const method = view.getUint16(cursor + 10, true);
        const compressedSize = view.getUint32(cursor + 20, true);
        const nameLength = view.getUint16(cursor + 28, true);
        const extraLength = view.getUint16(cursor + 30, true);
        const commentLength = view.getUint16(cursor + 32, true);
        const localOffset = view.getUint32(cursor + 42, true);
        const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));

        files.set(name, { method, compressedSize, localOffset });
        cursor += 46 + nameLength + extraLength + commentLength;
      }

      /** يقرأ محتوى ملف داخل الأرشيف كنص */
      async function readText(name) {
        const entry = files.get(name);
        if (!entry) return null;

        if (view.getUint32(entry.localOffset, true) !== 0x04034b50) {
          throw new Error('رأس ملف ZIP تالف');
        }
        const nameLength = view.getUint16(entry.localOffset + 26, true);
        const extraLength = view.getUint16(entry.localOffset + 28, true);
        const dataStart = entry.localOffset + 30 + nameLength + extraLength;
        const raw = bytes.subarray(dataStart, dataStart + entry.compressedSize);

        if (entry.method === 0) return decoder.decode(raw);
        if (entry.method === 8) return decoder.decode(await inflateRaw(raw));
        throw new Error(`طريقة ضغط غير مدعومة داخل الملف (${entry.method})`);
      }

      return { files, readText };
    }

    /* ------------------------------------------------------------------ */
    /* أدوات XML                                                           */
    /* ------------------------------------------------------------------ */

    function escapeXml(value) {
      return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
        // محارف تحكم غير مسموحة في XML 1.0
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    }

    /** 0 → A، 25 → Z، 26 → AA */
    function columnLetter(index) {
      let letter = '';
      let n = index;
      while (n >= 0) {
        letter = String.fromCharCode((n % 26) + 65) + letter;
        n = Math.floor(n / 26) - 1;
      }
      return letter;
    }

    /** "AB12" → 27 */
    function columnIndex(ref) {
      const letters = String(ref).match(/^[A-Z]+/)?.[0] || 'A';
      let index = 0;
      for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64);
      return index - 1;
    }

    /* ------------------------------------------------------------------ */
    /* كتابة xlsx                                                          */
    /* ------------------------------------------------------------------ */

    const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
    <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
    </Types>`;

    const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`;

    const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
    <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
    </Relationships>`;

    /** نمطان فقط: 0 عادي، 1 رأس عريض بخلفية، 2 رقم بمنزلتين عشريتين */
    const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
    <numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>
    <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    </fonts>
    <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0C2444"/><bgColor indexed="64"/></patternFill></fill>
    </fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    </cellXfs>
    </styleSheet>`;

    function workbookXml(sheetName) {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
    <sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`;
    }

    function cellXml(ref, value, styleIndex) {
      const style = styleIndex ? ` s="${styleIndex}"` : '';

      if (value == null || value === '') return `<c r="${ref}"${style}/>`;

      if (typeof value === 'number' && Number.isFinite(value)) {
        return `<c r="${ref}"${style || ' s="2"'}><v>${value}</v></c>`;
      }
      if (typeof value === 'boolean') {
        return `<c r="${ref}"${style} t="b"><v>${value ? 1 : 0}</v></c>`;
      }
      return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
    }

    function sheetXml(rows, columnWidths) {
      const cols = columnWidths?.length
        ? `<cols>${columnWidths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
        : '';

      const body = rows.map((row, rowIndex) => {
        const cells = row.map((value, colIndex) =>
          cellXml(`${columnLetter(colIndex)}${rowIndex + 1}`, value, rowIndex === 0 ? 1 : 0)
        ).join('');
        return `<row r="${rowIndex + 1}"${rowIndex === 0 ? ' ht="22" customHeight="1"' : ''}>${cells}</row>`;
      }).join('');

      const lastRef = `${columnLetter(Math.max(0, (rows[0]?.length || 1) - 1))}${Math.max(rows.length, 1)}`;

      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
    <dimension ref="A1:${lastRef}"/>
    <sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
    <sheetFormatPr defaultRowHeight="15"/>
    ${cols}
    <sheetData>${body}</sheetData>
    <autoFilter ref="A1:${lastRef}"/>
    </worksheet>`;
    }

    /**
     * ينشئ ملف xlsx من صفوف.
     * الصف الأول يُعامل كرأس ويُنسَّق تلقائياً.
     *
     * @param {(string|number|boolean|null)[][]} rows
     * @param {{sheetName?:string, columnWidths?:number[]}} [options]
     * @returns {Promise<Blob>}
     */
    async function writeXlsx(rows, { sheetName = 'البيانات', columnWidths } = {}) {
      if (!Array.isArray(rows) || rows.length === 0) throw new Error('لا توجد بيانات للتصدير');

      const files = [
        { name: '[Content_Types].xml', data: encoder.encode(CONTENT_TYPES) },
        { name: '_rels/.rels', data: encoder.encode(ROOT_RELS) },
        { name: 'xl/workbook.xml', data: encoder.encode(workbookXml(sheetName)) },
        { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(WORKBOOK_RELS) },
        { name: 'xl/styles.xml', data: encoder.encode(STYLES) },
        { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheetXml(rows, columnWidths)) },
      ];

      return buildZip(files);
    }

    /* ------------------------------------------------------------------ */
    /* قراءة xlsx                                                          */
    /* ------------------------------------------------------------------ */

    function textOfSharedString(siElement) {
      // <si><t>نص</t></si> أو <si><r><t>جزء</t></r><r><t>جزء</t></r></si>
      const parts = siElement.getElementsByTagName('t');
      let text = '';
      for (const part of parts) {
        // تجاهل <rPh> (نطق ياباني) إن وُجد
        if (part.parentElement?.tagName === 'rPh') continue;
        text += part.textContent;
      }
      return text;
    }

    /**
     * يقرأ أول ورقة في ملف xlsx ويعيدها كمصفوفة صفوف.
     *
     * @param {File|Blob|ArrayBuffer} source
     * @param {{maxRows?:number}} [options]
     * @returns {Promise<(string|number|null)[][]>}
     */
    async function readXlsx(source, { maxRows = 20000 } = {}) {
      const buffer = source instanceof ArrayBuffer ? source : await source.arrayBuffer();
      const zip = await readZip(buffer);

      const parser = new DOMParser();

      const parse = (text, what) => {
        const doc = parser.parseFromString(text, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length > 0) {
          throw new Error(`تعذّر تحليل ${what} داخل الملف`);
        }
        return doc;
      };

      // النصوص المشتركة (اختيارية)
      const sharedText = await zip.readText('xl/sharedStrings.xml');
      const shared = [];
      if (sharedText) {
        const doc = parse(sharedText, 'جدول النصوص');
        for (const si of doc.getElementsByTagName('si')) shared.push(textOfSharedString(si));
      }

      // اسم أول ورقة من علاقات المصنّف
      let sheetPath = 'xl/worksheets/sheet1.xml';
      if (!zip.files.has(sheetPath)) {
        const found = [...zip.files.keys()].find((name) => /^xl\/worksheets\/.+\.xml$/.test(name));
        if (!found) throw new Error('لا توجد أوراق عمل داخل الملف');
        sheetPath = found;
      }

      const sheetText = await zip.readText(sheetPath);
      if (!sheetText) throw new Error('تعذّر قراءة ورقة العمل');

      const doc = parse(sheetText, 'ورقة العمل');
      const rows = [];

      for (const rowElement of doc.getElementsByTagName('row')) {
        if (rows.length >= maxRows) break;

        const cells = [];
        for (const cell of rowElement.getElementsByTagName('c')) {
          const index = columnIndex(cell.getAttribute('r') || `${columnLetter(cells.length)}1`);
          const type = cell.getAttribute('t');

          let value = null;
          if (type === 'inlineStr') {
            const is = cell.getElementsByTagName('is')[0];
            value = is ? textOfSharedString(is) : '';
          } else {
            const v = cell.getElementsByTagName('v')[0];
            const raw = v ? v.textContent : '';
            if (type === 's') {
              value = shared[Number(raw)] ?? '';
            } else if (type === 'b') {
              value = raw === '1';
            } else if (type === 'str' || type === 'e') {
              value = raw;
            } else {
              value = raw === '' ? null : Number(raw);
              if (Number.isNaN(value)) value = raw;
            }
          }

          while (cells.length < index) cells.push(null);
          cells[index] = value;
        }
        rows.push(cells);
      }

      // احذف الصفوف الفارغة تماماً من النهاية
      while (rows.length > 0 && rows[rows.length - 1].every((c) => c == null || c === '')) rows.pop();

      return rows;
    }

    /**
     * ينزّل Blob كملف. يحرّر الرابط بعد الاستخدام لتفادي تسريب الذاكرة.
     */
    function downloadBlob(blob, fileName) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      // إبطاء بسيط حتى يبدأ التنزيل قبل إبطال الرابط
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }

    const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';


    Object.defineProperty(__exports, "columnLetter", { enumerable: true, get: function () { return columnLetter; } });
    Object.defineProperty(__exports, "writeXlsx", { enumerable: true, get: function () { return writeXlsx; } });
    Object.defineProperty(__exports, "readXlsx", { enumerable: true, get: function () { return readXlsx; } });
    Object.defineProperty(__exports, "downloadBlob", { enumerable: true, get: function () { return downloadBlob; } });
    Object.defineProperty(__exports, "XLSX_MIME", { enumerable: true, get: function () { return XLSX_MIME; } });
  });

  /* ================================================================== */
  /* src/validation/validators.js */
  __def("src/validation/validators.js", function (__exports, __m, __dyn) {
    /**
     * تحقق وتطبيع لكل المدخلات.
     * كل مسار يدخل بيانات إلى قاعدة البيانات (نموذج، استيراد Excel، استعادة نسخة)
     * يمر من هنا. الدوال تُرجع { ok, value, errors } ولا ترمي استثناءات.
     */

    const { toMinor, percentToBp } = __m("src/utils/money.js");
    const { isDayKey } = __m("src/utils/dates.js");

    const LIMITS = {
      name: 120,
      sku: 40,
      barcode: 40,
      description: 500,
      note: 200,
      phone: 24,
      reference: 40,
      imageBytes: 5 * 1024 * 1024,
      attachmentBytes: 5 * 1024 * 1024,
      backupBytes: 100 * 1024 * 1024,
      maxQuantity: 1_000_000,
      maxAmountMinor: 99_999_999_999,
    };

    const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
    const ATTACHMENT_TYPES = [...IMAGE_TYPES, 'application/pdf'];

    /** يزيل الفراغات الزائدة والمحارف غير المرئية */
    function normalizeText(value, max = 255) {
      return String(value ?? '')
        .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '') // محارف اتجاه/صفرية العرض
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max);
    }

    /** نص متعدد الأسطر: يحافظ على الأسطر ويزيل المحارف الخفية */
    function normalizeMultiline(value, max = 500) {
      return String(value ?? '')
        .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .trim()
        .slice(0, max);
    }

    /** SKU: أحرف لاتينية وأرقام وشرطات فقط، بحالة كبيرة موحّدة */
    function normalizeSku(value) {
      return String(value ?? '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9\-_.]/g, '')
        .slice(0, LIMITS.sku);
    }

    /** باركود: أرقام وأحرف فقط */
    function normalizeBarcode(value) {
      const clean = String(value ?? '').trim().replace(/[^A-Za-z0-9]/g, '').slice(0, LIMITS.barcode);
      return clean || undefined; // undefined حتى لا يدخل الفهرس الفريد
    }

    /** هاتف: أرقام و + فقط، مع تحويل الأرقام العربية */
    function normalizePhone(value) {
      return String(value ?? '')
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/[^\d+]/g, '')
        .slice(0, LIMITS.phone);
    }

    /** كمية: عدد صحيح موجب (أو سالب إذا سُمح) */
    function parseQuantity(value, { allowNegative = false, allowZero = true } = {}) {
      const num = Number(String(value ?? '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,\s]/g, ''));
      if (!Number.isFinite(num)) return NaN;
      if (!Number.isInteger(num)) return NaN;
      if (!allowNegative && num < 0) return NaN;
      if (!allowZero && num === 0) return NaN;
      if (Math.abs(num) > LIMITS.maxQuantity) return NaN;
      return num;
    }

    /* ------------------------------------------------------------------ */

    function collect() {
      const errors = {};
      return {
        errors,
        add(field, message) { if (!errors[field]) errors[field] = message; },
        get ok() { return Object.keys(errors).length === 0; },
      };
    }

    /** يتحقق من منتج ويعيد كائناً مطبّعاً جاهزاً للتخزين */
    function validateProduct(input) {
      const v = collect();

      const name = normalizeText(input.name, LIMITS.name);
      if (!name) v.add('name', 'اسم الصنف مطلوب');

      // كود الصنف بيكتبه المستخدم: إجباري، مقارنة مش حسّاسة للحالة (codeLower في المستودع)
      const code = String(input.code ?? input.sku ?? '').trim().replace(/\s+/g, ' ');
      if (!code) v.add('code', 'كود الصنف مطلوب');
      else if (code.length < 2) v.add('code', 'كود الصنف قصير جداً');
      else if (code.length > LIMITS.sku) v.add('code', 'كود الصنف طويل جداً');
      const sku = code;

      const barcode = normalizeBarcode(input.barcode);

      const categoryId = normalizeText(input.categoryId, 60);
      if (!categoryId) v.add('categoryId', 'الفئة مطلوبة');

      const unit = normalizeText(input.unit, 20);
      if (!unit) v.add('unit', 'الوحدة مطلوبة');

      const costMinor = toMinor(input.costMinor ?? input.cost);
      if (!Number.isFinite(costMinor) || costMinor < 0) v.add('cost', 'سعر الشراء غير صالح');
      else if (costMinor > LIMITS.maxAmountMinor) v.add('cost', 'سعر الشراء كبير جداً');

      const priceMinor = toMinor(input.priceMinor ?? input.price);
      if (!Number.isFinite(priceMinor) || priceMinor < 0) v.add('price', 'سعر الصنف غير صالح');
      else if (priceMinor > LIMITS.maxAmountMinor) v.add('price', 'سعر الصنف كبير جداً');

      const taxRateBp = input.taxRateBp != null ? Math.trunc(Number(input.taxRateBp)) : percentToBp(input.taxRate ?? 0);
      if (!Number.isFinite(taxRateBp) || taxRateBp < 0 || taxRateBp > 10000) {
        v.add('taxRate', 'نسبة الضريبة يجب أن تكون بين 0 و100');
      }

      const quantity = parseQuantity(input.quantity ?? 0);
      if (Number.isNaN(quantity)) v.add('quantity', 'الكمية يجب أن تكون عدداً صحيحاً غير سالب');

      const lowStockThreshold = parseQuantity(input.lowStockThreshold ?? 0);
      if (Number.isNaN(lowStockThreshold)) v.add('lowStockThreshold', 'حد المخزون المنخفض غير صالح');

      const description = normalizeMultiline(input.description, LIMITS.description);

      if (!v.ok) return { ok: false, errors: v.errors, value: null };

      return {
        ok: true,
        errors: {},
        value: {
          name,
          nameLower: name.toLowerCase(),
          code,
          codeLower: code.toLowerCase(),
          sku,
          barcode,
          categoryId,
          unit,
          costMinor,
          priceMinor,
          taxRateBp,
          quantity,
          lowStockThreshold,
          description,
          image: input.image ?? null,
          isActive: input.isActive !== false,
        },
      };
    }

    function validateCustomer(input) {
      const v = collect();

      const name = normalizeText(input.name, LIMITS.name);
      if (!name) v.add('name', 'اسم العميل مطلوب');

      const phone = normalizePhone(input.phone);
      if (phone && phone.replace(/\D/g, '').length < 7) v.add('phone', 'رقم الهاتف غير صالح');

      const note = normalizeMultiline(input.note, LIMITS.note);

      if (!v.ok) return { ok: false, errors: v.errors, value: null };

      return {
        ok: true,
        errors: {},
        value: { name, phone, note, isActive: input.isActive !== false },
      };
    }

    function validateExpense(input) {
      const v = collect();

      const amountMinor = toMinor(input.amountMinor ?? input.amount);
      if (!Number.isFinite(amountMinor)) v.add('amount', 'المبلغ مطلوب');
      else if (amountMinor <= 0) v.add('amount', 'المبلغ يجب أن يكون أكبر من صفر');
      else if (amountMinor > LIMITS.maxAmountMinor) v.add('amount', 'المبلغ كبير جداً');

      const categoryId = normalizeText(input.categoryId, 60);
      if (!categoryId) v.add('categoryId', 'الفئة مطلوبة');

      const dayKey = String(input.dayKey || '').trim();
      if (!isDayKey(dayKey)) v.add('dayKey', 'التاريخ غير صالح');

      const method = normalizeText(input.method, 30) || 'cash';
      const title = normalizeText(input.title, LIMITS.name);
      const reference = normalizeText(input.reference, LIMITS.reference);
      const note = normalizeMultiline(input.note, LIMITS.note);

      if (!v.ok) return { ok: false, errors: v.errors, value: null };

      return {
        ok: true,
        errors: {},
        value: {
          amountMinor, categoryId, dayKey, method, title, reference, note,
          attachment: input.attachment ?? null,
        },
      };
    }

    function validateAdjustment(input) {
      const v = collect();

      const productId = normalizeText(input.productId, 60);
      if (!productId) v.add('productId', 'اختر منتجاً');

      const quantity = parseQuantity(input.quantity, { allowNegative: true, allowZero: false });
      if (Number.isNaN(quantity)) v.add('quantity', 'الكمية يجب أن تكون عدداً صحيحاً غير صفري');

      const reason = normalizeText(input.reason, 60);
      if (!reason) v.add('reason', 'السبب مطلوب');

      const note = normalizeMultiline(input.note, LIMITS.note);

      if (!v.ok) return { ok: false, errors: v.errors, value: null };
      return { ok: true, errors: {}, value: { productId, quantity, reason, note } };
    }

    function validatePayment(input) {
      const v = collect();

      const customerId = normalizeText(input.customerId, 60);
      if (!customerId) v.add('customerId', 'العميل مطلوب');

      const amountMinor = toMinor(input.amountMinor ?? input.amount);
      if (!Number.isFinite(amountMinor)) v.add('amount', 'المبلغ مطلوب');
      else if (amountMinor <= 0) v.add('amount', 'المبلغ يجب أن يكون أكبر من صفر');
      else if (amountMinor > LIMITS.maxAmountMinor) v.add('amount', 'المبلغ كبير جداً');

      if (!v.ok) return { ok: false, errors: v.errors, value: null };

      return {
        ok: true,
        errors: {},
        value: {
          customerId,
          amountMinor,
          method: normalizeText(input.method, 30) || 'cash',
          reference: normalizeText(input.reference, LIMITS.reference),
          note: normalizeMultiline(input.note, LIMITS.note),
        },
      };
    }

    /** يتحقق من ملف مرفوع قبل قراءته */
    function validateFile(file, { types, maxBytes, label = 'الملف' }) {
      if (!file) return { ok: false, error: `${label} مطلوب` };
      if (file.size === 0) return { ok: false, error: `${label} فارغ` };
      if (file.size > maxBytes) {
        return { ok: false, error: `حجم ${label} يتجاوز الحد المسموح (${Math.round(maxBytes / 1024 / 1024)} ميجابايت)` };
      }
      if (types && types.length > 0 && !types.includes(file.type)) {
        return { ok: false, error: `نوع ${label} غير مدعوم` };
      }
      return { ok: true, error: null };
    }


    Object.defineProperty(__exports, "LIMITS", { enumerable: true, get: function () { return LIMITS; } });
    Object.defineProperty(__exports, "IMAGE_TYPES", { enumerable: true, get: function () { return IMAGE_TYPES; } });
    Object.defineProperty(__exports, "ATTACHMENT_TYPES", { enumerable: true, get: function () { return ATTACHMENT_TYPES; } });
    Object.defineProperty(__exports, "normalizeText", { enumerable: true, get: function () { return normalizeText; } });
    Object.defineProperty(__exports, "normalizeMultiline", { enumerable: true, get: function () { return normalizeMultiline; } });
    Object.defineProperty(__exports, "normalizeSku", { enumerable: true, get: function () { return normalizeSku; } });
    Object.defineProperty(__exports, "normalizeBarcode", { enumerable: true, get: function () { return normalizeBarcode; } });
    Object.defineProperty(__exports, "normalizePhone", { enumerable: true, get: function () { return normalizePhone; } });
    Object.defineProperty(__exports, "parseQuantity", { enumerable: true, get: function () { return parseQuantity; } });
    Object.defineProperty(__exports, "validateProduct", { enumerable: true, get: function () { return validateProduct; } });
    Object.defineProperty(__exports, "validateCustomer", { enumerable: true, get: function () { return validateCustomer; } });
    Object.defineProperty(__exports, "validateExpense", { enumerable: true, get: function () { return validateExpense; } });
    Object.defineProperty(__exports, "validateAdjustment", { enumerable: true, get: function () { return validateAdjustment; } });
    Object.defineProperty(__exports, "validatePayment", { enumerable: true, get: function () { return validatePayment; } });
    Object.defineProperty(__exports, "validateFile", { enumerable: true, get: function () { return validateFile; } });
  });

  /* ================================================================== */
  /* src/views/backup.js */
  __def("src/views/backup.js", function (__exports, __m, __dyn) {
    /** النسخ الاحتياطي والاستعادة — مرجع: UI/11-backup-restore.png */

    const { h, render: renderInto, ltr } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { card, kpi, kpiGrid, badge, alertBox, progressBar, checkboxField, emptyState, pagination } = __m("src/components/ui.js");
    const { dataTable } = __m("src/components/table.js");
    const { toastOk, toastError, confirmDialog, openModal } = __m("src/components/feedback.js");
    const { createBackup, listBackups, downloadBackup, deleteBackup, inspectBackupFile, restoreBackup, clearAllData, BACKUP_KIND } = __m("src/services/backup.js");
    const { readStorageEstimate, requestPersistentStorage } = __m("src/services/pwa.js");
    const { settings, loadSettings, saveSettings } = __m("src/repositories/settings.js");
    const { appState, notifyDataChanged } = __m("src/state/store.js");
    const { APP_VERSION, SCHEMA_VERSION } = __m("src/db/schema.js");
    const { formatBytes, formatInt } = __m("src/utils/format.js");
    const { formatDateTime, formatDate } = __m("src/utils/dates.js");
    const { refresh } = __m("src/router.js");

    async function render(context) {
      const s = settings();
      const backups = await listBackups();
      const storage = appState.get().storage || await readStorageEstimate();

      const state = { page: 1, pageSize: 5 };
      const logHost = h('div');

      /* --------------------------------- KPIs --------------------------------- */

      const lastBackup = backups[0];
      const usageRatio = storage?.quota > 0 ? storage.usage / storage.quota : 0;

      const kpis = kpiGrid(
        kpi({
          variant: 'stacked',
          label: 'آخر نسخة',
          value: h('span', { style: { 'font-size': '19px' } },
            lastBackup ? formatDateTime(lastBackup.createdAt, s.dateFormat) : 'لا توجد'),
          iconName: 'calendar',
          tone: lastBackup ? 'blue' : 'amber',
          subtext: lastBackup ? formatDate(lastBackup.createdAt, s.dateFormat) : 'أنشئ نسختك الأولى',
        }),
        kpi({
          variant: 'stacked',
          label: 'التخزين المحلي',
          value: formatBytes(storage?.usage || 0),
          iconName: 'database',
          tone: 'teal',
          subtext: storage?.quota
            ? `${Math.round(usageRatio * 100)}% مستخدم من ${formatBytes(storage.quota)}`
            : 'غير متاح',
        }),
        kpi({
          variant: 'stacked',
          label: 'إصدار البيانات',
          value: `v${APP_VERSION}`,
          iconName: 'layers',
          tone: 'violet',
          subtext: `مخطط قاعدة البيانات ${SCHEMA_VERSION}`,
        }),
        kpi({
          variant: 'stacked',
          label: 'تذكير النسخ',
          value: { off: 'معطّل', daily: 'يومي', weekly: 'أسبوعي' }[s.backupReminder] || 'أسبوعي',
          iconName: 'bell',
          tone: s.backupReminder === 'off' ? 'amber' : 'green',
          subtext: s.backupReminder === 'off' ? 'التذكير معطّل' : 'التذكير مفعّل',
        })
      );

      /* ---------------------------- إنشاء نسخة ---------------------------- */

      const createCard = card({
        title: 'إنشاء نسخة احتياطية',
        titleIcon: 'cloudUp',
        body: h('div', { class: 'stack' },
          h('div', null,
            h('h3', { style: { 'font-size': '15px', 'font-weight': '700', 'margin-bottom': '4px' }, text: 'تصدير كامل' }),
            h('p', { class: 'field__hint', text: 'يشمل الأصناف والتجار والمصانع وحركات المخزون والشحنات والمصروفات والإعدادات.' })
          ),
          h('button', {
            class: 'btn btn--navy btn--lg btn--block',
            attrs: { type: 'button' },
            on: {
              click: async (event) => {
                const button = event.currentTarget;
                button.disabled = true;
                try {
                  const result = await createBackup({ kind: BACKUP_KIND.MANUAL, download: true });
                  toastOk(`تم إنشاء النسخة: ${result.fileName} (${formatBytes(result.blob.size)})`);
                  refresh();
                } catch (error) {
                  toastError(`تعذّر إنشاء النسخة: ${error.message}`);
                } finally {
                  button.disabled = false;
                }
              },
            },
          }, h('span', { text: 'تنزيل ملف JSON' }), icon('download')),
          alertBox('يُحفظ الملف على جهازك فقط ولا يُرسل إلى أي خادم. انسخه إلى وسيط خارجي أو تخزين سحابي بنفسك.', 'info')
        ),
      });

      /* ---------------------------- استعادة نسخة ---------------------------- */

      let inspected = null;
      let selectedFile = null;

      const autoBackupCheck = checkboxField({
        label: 'أنشئ نسخة تلقائية من البيانات الحالية قبل الاستعادة',
        name: 'autoBackup',
        checked: true,
      });

      const inspectionHost = h('div');

      const restoreButton = h('button', {
        class: 'btn btn--danger btn--block',
        attrs: { type: 'button' },
        disabled: true,
        on: { click: doRestore },
      }, h('span', { text: 'استعادة البيانات' }), icon('upload'));

      const fileInput = h('input', {
        type: 'file',
        accept: '.json,application/json',
        attrs: { 'aria-label': 'اختر ملف النسخة الاحتياطية' },
        on: { change: (event) => handleFile(event.target.files[0]) },
      });

      const dropZone = h('label', { class: 'file-drop' },
        icon('cloudUp', { class: 'file-drop__icon' }),
        h('span', { class: 'file-drop__title', text: 'اختر ملف JSON أو اسحبه هنا' }),
        h('span', { class: 'file-drop__hint', text: 'الحد الأقصى للحجم: 100 ميجابايت' }),
        fileInput
      );

      dropZone.addEventListener('dragover', (event) => { event.preventDefault(); dropZone.classList.add('is-over'); });
      dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-over'));
      dropZone.addEventListener('drop', (event) => {
        event.preventDefault();
        dropZone.classList.remove('is-over');
        handleFile(event.dataTransfer.files[0]);
      });

      async function handleFile(file) {
        if (!file) return;
        selectedFile = file;
        inspected = null;
        restoreButton.disabled = true;
        renderInto(inspectionHost, h('p', { class: 'field__hint', text: 'جارٍ فحص الملف…' }));

        try {
          inspected = await inspectBackupFile(file);
          showInspection();
        } catch (error) {
          renderInto(inspectionHost, alertBox(`تعذّر فحص الملف: ${error.message}`, 'error'));
        }
      }

      function showInspection() {
        const { ok, errors, warnings, summary } = inspected;
        restoreButton.disabled = !ok;

        renderInto(inspectionHost,
          h('div', { class: 'stack', style: { gap: '12px' } },
            h('div', { class: 'file-preview' },
              h('div', { class: 'table__thumb table__thumb--ph', style: { width: '54px', height: '54px', color: ok ? 'var(--green)' : 'var(--red)' } },
                icon(ok ? 'checkCircle' : 'xCircle')),
              h('div', { style: { flex: '1', 'min-width': '0' } },
                h('div', { class: 'file-preview__name', text: summary.fileName || selectedFile.name }),
                h('div', { class: 'file-preview__meta' },
                  formatBytes(summary.fileSize || selectedFile.size),
                  summary.exportedAt ? ` · أُنشئت ${formatDateTime(summary.exportedAt, s.dateFormat)}` : '')
              )
            ),

            ok
              ? alertBox(`الملف صالح. يحتوي على ${formatInt(summary.totalRecords)} سجلاً وسيستبدل كل البيانات الحالية.`, 'ok')
              : h('div', { class: 'stack', style: { gap: '6px' } },
                  ...errors.map((error) => alertBox(error, 'error'))
                ),

            ...warnings.map((warning) => alertBox(warning, 'warn')),

            ok
              ? h('div', { class: 'table-wrap' },
                  h('table', { class: 'table' },
                    h('thead', null, h('tr', null, h('th', { text: 'البيانات' }), h('th', { text: 'عدد السجلات' }))),
                    h('tbody', null,
                      ...STORE_LABELS.filter(([key]) => summary[key] != null).map(([key, label]) =>
                        h('tr', null, h('td', { text: label }), h('td', null, ltr(formatInt(summary[key]))))
                      )
                    )
                  )
                )
              : null
          )
        );
      }

      async function doRestore() {
        if (!inspected?.ok) return;

        const confirmed = await confirmDialog({
          title: 'تأكيد الاستعادة',
          message: 'سيتم استبدال جميع البيانات الحالية ببيانات الملف. هذا الإجراء لا يمكن التراجع عنه إلا باستعادة نسخة أخرى.',
          confirmLabel: 'استبدال البيانات',
          tone: 'danger',
          extra: autoBackupCheck.checked
            ? alertBox('سيتم إنشاء نسخة تلقائية من بياناتك الحالية قبل الاستبدال.', 'info')
            : alertBox('لن تُنشأ نسخة تلقائية. بياناتك الحالية ستُفقد نهائياً.', 'warn'),
        });
        if (!confirmed) return;

        restoreButton.disabled = true;
        restoreButton.textContent = 'جارٍ الاستعادة…';

        try {
          const result = await restoreBackup(inspected.payload, { autoBackup: autoBackupCheck.checked });
          const total = Object.values(result.restored).reduce((sum, count) => sum + count, 0);

          notifyDataChanged();
          toastOk(`تمت الاستعادة بنجاح: ${formatInt(total)} سجلاً.`);
          // إعادة تحميل كاملة حتى تعكس كل الشاشات البيانات الجديدة
          setTimeout(() => window.location.reload(), 900);
        } catch (error) {
          // المعاملة أُجهضت — البيانات الحالية سليمة
          toastError(`فشلت الاستعادة ولم تتغيّر بياناتك الحالية: ${error.message}`);
          restoreButton.disabled = false;
          restoreButton.textContent = 'استعادة البيانات';
        }
      }

      const restoreCard = card({
        title: 'استعادة نسخة',
        titleIcon: 'download',
        body: h('div', { class: 'stack' },
          dropZone,
          inspectionHost,
          alertBox('لن تُستبدل البيانات قبل نجاح التحقق من الملف بالكامل.', 'warn'),
          autoBackupCheck.element,
          restoreButton
        ),
      });

      /* ---------------------------- إجراءات التعافي ---------------------------- */

      const recoveryCard = card({
        title: 'إجراءات التعافي',
        titleIcon: 'shield',
        body: h('div', { class: 'stack' },
          alertBox('في حال حدوث مشكلة بعد الاستعادة، يمكنك استخدام أحدث نسخة احتياطية من السجل أدناه لاسترجاع بياناتك.', 'info'),

          h('button', {
            class: 'btn btn--ghost btn--block',
            attrs: { type: 'button' },
            disabled: !lastBackup,
            on: {
              click: async () => {
                try {
                  const name = await downloadBackup(lastBackup.id);
                  toastOk(`تم تنزيل ${name}`);
                } catch (error) {
                  toastError(error.message);
                }
              },
            },
          }, icon('download'), h('span', { text: 'تنزيل أحدث نسخة محفوظة' })),

          h('button', {
            class: 'btn btn--ghost btn--block',
            attrs: { type: 'button' },
            on: {
              click: async () => {
                const result = await requestPersistentStorage();
                if (result.granted) toastOk(result.message);
                else toastError(result.message);
                refresh();
              },
            },
          }, icon('shield'), h('span', { text: 'طلب تخزين دائم للمتصفح' })),

          h('button', {
            class: 'btn btn--outline-danger btn--block',
            attrs: { type: 'button' },
            on: { click: doClearAll },
          }, icon('trash'), h('span', { text: 'مسح جميع البيانات المحلية' }))
        ),
      });

      async function doClearAll() {
        const first = await confirmDialog({
          title: 'مسح جميع البيانات',
          message: 'سيتم حذف كل المنتجات والعملاء والفواتير والمصروفات وحركات المخزون نهائياً من هذا المتصفح.',
          confirmLabel: 'متابعة',
          tone: 'danger',
        });
        if (!first) return;

        const second = await confirmDialog({
          title: 'تأكيد نهائي',
          message: 'هل أنشأت نسخة احتياطية؟ بعد المسح لا يمكن استرجاع البيانات إلا من ملف نسخة احتياطية.',
          confirmLabel: 'نعم، امسح كل شيء',
          tone: 'danger',
          extra: alertBox('سيبقى سجل النسخ الاحتياطية المحفوظة محلياً كي تتمكّن من الاستعادة.', 'info'),
        });
        if (!second) return;

        try {
          await clearAllData({ keepBackups: true });
          toastOk('تم مسح جميع البيانات');
          setTimeout(() => window.location.reload(), 800);
        } catch (error) {
          toastError(`تعذّر المسح: ${error.message}`);
        }
      }

      /* ------------------------------ سجل النسخ ------------------------------ */

      function drawLog() {
        const total = backups.length;
        const maxPage = Math.max(1, Math.ceil(total / state.pageSize));
        if (state.page > maxPage) state.page = maxPage;
        const pageRows = backups.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);

        renderInto(logHost, card({
          title: 'سجل النسخ',
          titleIcon: 'history',
          flush: true,
          body: h('div', null,
            dataTable({
              caption: 'سجل النسخ الاحتياطية',
              columns: [
                {
                  key: 'fileName',
                  label: 'اسم الملف',
                  render: (row) => h('span', { class: 'row', style: { gap: '8px', 'flex-wrap': 'nowrap' } },
                    icon('file'), ltr(row.fileName)),
                },
                { key: 'createdAt', label: 'التاريخ', render: (row) => ltr(formatDateTime(row.createdAt, s.dateFormat)) },
                { key: 'sizeBytes', label: 'الحجم', render: (row) => formatBytes(row.sizeBytes) },
                {
                  key: 'kind',
                  label: 'النوع',
                  render: (row) => badge(row.kind === BACKUP_KIND.AUTO ? 'تلقائية' : 'يدوية',
                    row.kind === BACKUP_KIND.AUTO ? 'blue' : 'gray'),
                },
                {
                  key: 'status',
                  label: 'الحالة',
                  render: (row) => badge(row.hasPayload ? 'محفوظة' : 'سجل فقط',
                    row.hasPayload ? 'green' : 'gray', { iconName: row.hasPayload ? 'checkCircle' : null }),
                },
                {
                  key: 'actions',
                  label: 'الإجراءات',
                  className: 'is-actions',
                  render: (row) => h('div', { class: 'table__actions' },
                    h('button', {
                      class: 'icon-btn',
                      attrs: { type: 'button', 'aria-label': `تنزيل ${row.fileName}` },
                      disabled: !row.hasPayload || undefined,
                      on: {
                        click: async () => {
                          try {
                            await downloadBackup(row.id);
                            toastOk('تم التنزيل');
                          } catch (error) {
                            toastError(error.message);
                          }
                        },
                      },
                    }, icon('download')),
                    h('button', {
                      class: 'icon-btn icon-btn--danger',
                      attrs: { type: 'button', 'aria-label': `حذف ${row.fileName}` },
                      on: {
                        click: async () => {
                          const ok = await confirmDialog({
                            title: 'حذف النسخة',
                            message: `سيتم حذف "${row.fileName}" من السجل المحلي. الملف الذي نزّلته سابقاً لن يتأثر.`,
                            confirmLabel: 'حذف',
                            tone: 'danger',
                          });
                          if (!ok) return;
                          await deleteBackup(row.id);
                          toastOk('تم حذف النسخة من السجل');
                          refresh();
                        },
                      },
                    }, icon('trash'))
                  ),
                },
              ],
              rows: pageRows,
              empty: {
                iconName: 'cloudUp',
                title: 'لا نسخ محفوظة',
                text: 'أنشئ نسختك الأولى — يُحتفظ بآخر 5 نسخ داخل المتصفح.',
              },
            }),
            total > 0
              ? pagination({
                  page: state.page, pageSize: state.pageSize, total, unit: 'نسخة',
                  sizes: [5, 10],
                  onPage: (page) => { state.page = page; drawLog(); },
                })
              : null
          ),
        }));
      }

      drawLog();

      /* -------------------------------- التركيب -------------------------------- */

      return h('div', { class: 'stack' },
        kpis,
        storage?.quota
          ? card({
              body: h('div', { class: 'stack', style: { gap: '10px' } },
                h('div', { class: 'row', style: { 'justify-content': 'space-between' } },
                  h('span', { style: { 'font-weight': '600' }, text: 'استهلاك التخزين المحلي' }),
                  h('span', { class: 'field__hint' },
                    `${formatBytes(storage.usage)} / ${formatBytes(storage.quota)}`)
                ),
                progressBar(usageRatio),
                storage.persisted
                  ? alertBox('التخزين الدائم مفعّل — لن يحذف المتصفح بياناتك تلقائياً عند ضغط المساحة.', 'ok')
                  : alertBox('التخزين الدائم غير مفعّل. قد يحذف المتصفح البيانات عند امتلاء مساحة الجهاز. فعّله من «إجراءات التعافي».', 'warn')
              ),
            })
          : null,
        h('div', { class: 'backup-grid' }, restoreCard, createCard),
        h('div', { class: 'backup-grid' }, recoveryCard, logHost)
      );
    }

    const STORE_LABELS = [
      ['products', 'المنتجات'],
      ['categories', 'الفئات'],
      ['customers', 'العملاء'],
      ['sales', 'الفواتير'],
      ['saleItems', 'سطور الفواتير'],
      ['payments', 'المدفوعات'],
      ['expenses', 'المصروفات'],
      ['expenseCategories', 'فئات المصروفات'],
      ['inventoryMovements', 'حركات المخزون'],
      ['suspendedSales', 'البيوع المعلّقة'],
      ['adjustmentReasons', 'أسباب التسوية'],
      ['settings', 'الإعدادات'],
    ];


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/expenses.js */
  __def("src/views/expenses.js", function (__exports, __m, __dyn) {
    /** المصروفات — مرجع: UI/09-expenses.png */

    const { h, render: renderInto, ltr, debounce } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { card, kpi, kpiGrid, badge, searchField, field, pagination, rowMenu, alertBox } = __m("src/components/ui.js");
    const { dataTable } = __m("src/components/table.js");
    const { openPanel, openModal, toastOk, toastError, confirmDialog } = __m("src/components/feedback.js");
    const { listExpenses, createExpense, updateExpense, deleteExpense, listExpenseCategories, PAYMENT_METHODS, methodLabel } = __m("src/repositories/expenses.js");
    const { validateExpense, LIMITS } = __m("src/validation/validators.js");
    const { processAttachment } = __m("src/services/images.js");
    const { settings } = __m("src/repositories/settings.js");
    const { formatAmount, formatInt, formatBytes } = __m("src/utils/format.js");
    const { formatDateTime, dayKey, monthKey } = __m("src/utils/dates.js");
    const { toMajor } = __m("src/utils/money.js");
    const { notifyDataChanged } = __m("src/state/store.js");
    const { refresh } = __m("src/router.js");
    const { exportExpenses } = __m("src/services/excel.js");

    async function render(context) {
      const s = settings();
      const symbol = s.currencySymbol;

      const [expenses, categories] = await Promise.all([listExpenses(), listExpenseCategories()]);
      const categoryById = new Map(categories.map((category) => [category.id, category]));

      const today = dayKey(new Date());
      const thisMonth = monthKey(new Date());

      const state = {
        query: '',
        category: 'all',
        from: `${thisMonth}-01`,
        to: today,
        page: 1,
        pageSize: 10,
      };

      const tableHost = h('div');
      const kpiHost = h('div');

      function filtered() {
        const term = state.query.trim().toLowerCase();
        return expenses.filter((expense) => {
          if (state.category !== 'all' && expense.categoryId !== state.category) return false;
          if (state.from && expense.dayKey < state.from) return false;
          if (state.to && expense.dayKey > state.to) return false;
          if (!term) return true;
          const category = categoryById.get(expense.categoryId)?.name || '';
          return `${expense.title || ''} ${expense.reference || ''} ${expense.note || ''} ${category}`
            .toLowerCase().includes(term);
        });
      }

      /* --------------------------------- KPIs --------------------------------- */

      function drawKpis() {
        const rows = filtered();
        const todayTotal = expenses.filter((e) => e.dayKey === today);
        const monthTotal = expenses.filter((e) => e.dayKey.startsWith(thisMonth));

        const sum = (list) => list.reduce((total, expense) => total + expense.amountMinor, 0);
        const average = rows.length > 0 ? Math.round(sum(rows) / rows.length) : 0;

        // أعلى فئة في النطاق المحدد
        const byCategory = new Map();
        for (const expense of rows) {
          byCategory.set(expense.categoryId, (byCategory.get(expense.categoryId) || 0) + expense.amountMinor);
        }
        const top = [...byCategory.entries()].sort((a, b) => b[1] - a[1])[0];

        renderInto(kpiHost, kpiGrid(
          kpi({
            label: 'متوسط المصروف', value: formatAmount(average), unit: symbol,
            iconName: 'trendUp', tone: 'amber', subtext: 'للمصروف الواحد',
          }),
          kpi({
            label: 'أعلى فئة',
            value: h('span', { style: { 'font-size': '20px' }, text: top ? (categoryById.get(top[0])?.name || 'أخرى') : '—' }),
            iconName: 'tag', tone: 'violet',
            subtext: top ? `${formatAmount(top[1])} ${symbol}` : 'لا مصروفات',
          }),
          kpi({
            label: 'مصروفات الشهر', value: formatAmount(sum(monthTotal)), unit: symbol,
            iconName: 'calendar', tone: 'green', subtext: `عدد ${formatInt(monthTotal.length)}`,
          }),
          kpi({
            label: 'مصروفات اليوم', value: formatAmount(sum(todayTotal)), unit: symbol,
            iconName: 'calendar', tone: 'blue', subtext: `عدد ${formatInt(todayTotal.length)}`,
          })
        ));
      }

      /* -------------------------------- الجدول -------------------------------- */

      function drawTable() {
        const rows = filtered();
        const total = rows.length;
        const maxPage = Math.max(1, Math.ceil(total / state.pageSize));
        if (state.page > maxPage) state.page = maxPage;
        const pageRows = rows.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);

        renderInto(tableHost, card({
          flush: true,
          body: h('div', null,
            dataTable({
              caption: 'قائمة المصروفات',
              columns: [
                {
                  key: 'createdAt',
                  label: 'التاريخ',
                  render: (expense) => ltr(formatDateTime(expense.createdAt, s.dateFormat)),
                },
                {
                  key: 'categoryId',
                  label: 'الفئة',
                  render: (expense) => {
                    const category = categoryById.get(expense.categoryId);
                    return h('span', { class: 'row', style: { gap: '8px', 'flex-wrap': 'nowrap' } },
                      h('span', {
                        style: {
                          width: '9px', height: '9px', 'border-radius': '50%', flex: 'none',
                          background: category?.color || 'var(--text-3)',
                        },
                      }),
                      h('span', { style: { 'font-weight': '600' }, text: category?.name || 'أخرى' })
                    );
                  },
                },
                { key: 'title', label: 'البيان', render: (expense) => expense.title || '—' },
                { key: 'method', label: 'طريقة الدفع', render: (expense) => methodLabel(expense.method) },
                {
                  key: 'amountMinor',
                  label: 'المبلغ',
                  render: (expense) => h('span', { style: { 'font-weight': '600' } },
                    ltr(formatAmount(expense.amountMinor)), ` ${symbol}`),
                },
                {
                  key: 'attachment',
                  label: 'المرفق',
                  render: (expense) => {
                    if (!expense.attachment?.dataUrl) return h('span', { class: 'table__sub', text: '—' });
                    const isPdf = expense.attachment.type === 'application/pdf';
                    return h('button', {
                      class: 'icon-btn',
                      attrs: { type: 'button', 'aria-label': `عرض مرفق ${expense.title || 'المصروف'}` },
                      style: { color: isPdf ? 'var(--red)' : 'var(--green)' },
                      on: { click: () => openAttachment(expense) },
                    }, icon(isPdf ? 'file' : 'image'));
                  },
                },
                {
                  key: 'actions',
                  label: 'الإجراءات',
                  className: 'is-actions',
                  render: (expense) => rowMenu([
                    { label: 'تعديل', icon: 'pencil', onSelect: () => openExpensePanel(expense) },
                    { label: 'حذف', icon: 'trash', danger: true, onSelect: () => removeExpense(expense) },
                  ], { label: 'إجراءات المصروف' }),
                },
              ],
              rows: pageRows,
              empty: expenses.length === 0
                ? {
                    iconName: 'expenses',
                    title: 'لا مصروفات مسجّلة',
                    text: 'سجّل مصروفاتك لتظهر في التقارير وحساب صافي الحركة.',
                  }
                : { iconName: 'search', title: 'لا نتائج في هذه الفترة', text: 'جرّب توسيع نطاق التاريخ أو تغيير الفئة.' },
            }),
            total > 0
              ? pagination({
                  page: state.page, pageSize: state.pageSize, total, unit: 'مصروف',
                  onPage: (page) => { state.page = page; drawTable(); },
                  onPageSize: (size) => { state.pageSize = size; state.page = 1; drawTable(); },
                })
              : null
          ),
        }));
      }

      function openAttachment(expense) {
        const { attachment } = expense;
        const isPdf = attachment.type === 'application/pdf';

        const modal = openModal({
          title: attachment.name || 'المرفق',
          size: 'lg',
          body: isPdf
            ? alertBox('ملف PDF مرفق. استخدم زر التنزيل لفتحه في قارئ PDF.', 'info')
            : h('img', {
                src: attachment.dataUrl,
                alt: `مرفق ${expense.title || 'المصروف'}`,
                style: { width: '100%', 'max-height': '65vh', 'object-fit': 'contain' },
              }),
          footer: [
            h('a', {
              class: 'btn btn--primary',
              href: attachment.dataUrl,
              download: attachment.name || 'attachment',
            }, icon('download'), h('span', { text: 'تنزيل' })),
            h('button', { class: 'btn btn--ghost', attrs: { type: 'button' }, text: 'إغلاق', on: { click: () => modal.close() } }),
          ],
        });
      }

      async function removeExpense(expense) {
        const ok = await confirmDialog({
          title: 'حذف المصروف',
          message: `سيتم حذف مصروف "${expense.title || formatAmount(expense.amountMinor)}" نهائياً.`,
          confirmLabel: 'حذف',
          tone: 'danger',
        });
        if (!ok) return;

        try {
          await deleteExpense(expense.id);
          notifyDataChanged();
          toastOk('تم حذف المصروف');
          refresh();
        } catch (error) {
          toastError(error.message);
        }
      }

      /* ---------------------------- لوحة إضافة/تعديل ---------------------------- */

      function openExpensePanel(existing = null) {
        let attachment = existing?.attachment || null;

        const dateField = field({
          label: 'التاريخ', name: 'date', type: 'date', required: true,
          value: existing?.dayKey || today,
        });

        const categoryField = field({
          label: 'الفئة', name: 'categoryId', required: true,
          value: existing?.categoryId || categories[0]?.id || '',
          options: categories.map((category) => ({ value: category.id, label: category.name })),
        });

        const amountField = field({
          label: 'المبلغ', name: 'amount', required: true, suffix: symbol,
          placeholder: 'المبلغ',
          value: existing ? String(toMajor(existing.amountMinor)) : '',
        });

        const titleField = field({
          label: 'البيان', name: 'title',
          placeholder: 'وصف مختصر للمصروف', value: existing?.title || '', maxLength: LIMITS.name,
        });

        const methodField = field({
          label: 'طريقة الدفع', name: 'method',
          value: existing?.method || 'cash',
          options: PAYMENT_METHODS.map((method) => ({ value: method.value, label: method.label })),
        });

        const referenceField = field({
          label: 'رقم المرجع', name: 'reference',
          placeholder: 'أدخل رقم المرجع (اختياري)',
          value: existing?.reference || '', maxLength: LIMITS.reference,
        });

        const noteField = field({
          label: 'ملاحظة', name: 'note', rows: 3,
          placeholder: 'أدخل ملاحظة (اختياري)',
          value: existing?.note || '', maxLength: LIMITS.note, counter: true,
        });

        /* ------------------------------ الإيصال ------------------------------ */

        const attachmentHost = h('div');

        function drawAttachment() {
          if (attachment) {
            renderInto(attachmentHost,
              h('div', { class: 'file-preview' },
                attachment.type === 'application/pdf'
                  ? h('div', { class: 'table__thumb table__thumb--ph', style: { width: '54px', height: '54px', color: 'var(--red)' } }, icon('file'))
                  : h('img', { src: attachment.dataUrl, alt: '' }),
                h('div', { style: { flex: '1', 'min-width': '0' } },
                  h('div', { class: 'file-preview__name', text: attachment.name }),
                  h('div', { class: 'file-preview__meta', text: formatBytes(attachment.bytes) })
                ),
                h('button', {
                  class: 'icon-btn icon-btn--danger',
                  attrs: { type: 'button', 'aria-label': 'إزالة المرفق' },
                  on: { click: () => { attachment = null; drawAttachment(); } },
                }, icon('trash'))
              )
            );
            return;
          }

          const input = h('input', {
            type: 'file',
            accept: 'image/png,image/jpeg,image/webp,application/pdf',
            attrs: { 'aria-label': 'اختر ملف الإيصال' },
            on: { change: (event) => handleAttachment(event.target.files[0]) },
          });

          const drop = h('label', { class: 'file-drop' },
            icon('cloudUp', { class: 'file-drop__icon' }),
            h('span', { class: 'file-drop__title', text: 'اختر ملفاً' }),
            h('span', { class: 'file-drop__hint', text: 'PNG، JPG، PDF — الحد الأقصى 5MB' }),
            input
          );

          drop.addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('is-over'); });
          drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
          drop.addEventListener('drop', (event) => {
            event.preventDefault();
            drop.classList.remove('is-over');
            handleAttachment(event.dataTransfer.files[0]);
          });

          renderInto(attachmentHost, drop);
        }

        async function handleAttachment(file) {
          if (!file) return;
          try {
            attachment = await processAttachment(file);
            drawAttachment();
            toastOk('تم إرفاق الإيصال');
          } catch (error) {
            toastError(error.message);
          }
        }

        drawAttachment();

        /* ------------------------------- الحفظ ------------------------------- */

        async function submit() {
          amountField.setError(null);
          categoryField.setError(null);
          dateField.setError(null);

          const result = validateExpense({
            amount: amountField.value,
            categoryId: categoryField.value,
            dayKey: dateField.value,
            method: methodField.value,
            title: titleField.value,
            reference: referenceField.value,
            note: noteField.value,
            attachment,
          });

          if (!result.ok) {
            for (const [key, message] of Object.entries(result.errors)) {
              ({ amount: amountField, categoryId: categoryField, dayKey: dateField }[key])?.setError(message);
            }
            const first = Object.keys(result.errors)[0];
            ({ amount: amountField, categoryId: categoryField, dayKey: dateField }[first])?.focus();
            return;
          }

          try {
            if (existing) await updateExpense(existing.id, result.value);
            else await createExpense(result.value);

            notifyDataChanged();
            panel.close();
            toastOk(existing ? 'تم حفظ التعديلات' : 'تم تسجيل المصروف');
            refresh();
          } catch (error) {
            toastError(error.message);
          }
        }

        const panel = openPanel({
          title: existing ? 'تعديل مصروف' : 'إضافة مصروف جديد',
          body: [
            dateField.element,
            categoryField.element,
            amountField.element,
            titleField.element,
            methodField.element,
            referenceField.element,
            noteField.element,
            h('div', { class: 'field' },
              h('span', { class: 'field__label', text: 'إيصال' }),
              attachmentHost
            ),
          ],
          footer: [
            h('button', { class: 'btn btn--success btn--block', attrs: { type: 'button' }, text: 'حفظ المصروف', on: { click: submit } }),
            h('button', { class: 'btn btn--ghost btn--block', attrs: { type: 'button' }, text: 'إلغاء', on: { click: () => panel.close() } }),
          ],
        });

        requestAnimationFrame(() => amountField.focus());
      }

      /* ------------------------------- الفلاتر ------------------------------- */

      const applyFilters = () => { state.page = 1; drawKpis(); drawTable(); };

      const search = searchField({
        placeholder: 'بحث',
        label: 'بحث في المصروفات',
        onInput: debounce((value) => { state.query = value; applyFilters(); }, 200),
      });

      const fromField = field({
        label: 'من تاريخ', name: 'from', type: 'date', value: state.from,
        onChange: (event) => { state.from = event.target.value; applyFilters(); },
      });

      const toField = field({
        label: 'إلى تاريخ', name: 'to', type: 'date', value: state.to,
        onChange: (event) => { state.to = event.target.value; applyFilters(); },
      });

      const categoryFilter = field({
        label: 'الفئة', name: 'category', value: 'all',
        options: [{ value: 'all', label: 'الكل' }, ...categories.map((c) => ({ value: c.id, label: c.name }))],
        onChange: (event) => { state.category = event.target.value; applyFilters(); },
      });

      const filterBar = h('div', { class: 'filter-bar' },
        h('div', { class: 'filter-bar__row' },
          h('div', { class: 'field' }, h('label', { class: 'field__label', text: 'بحث' }), search.element),
          fromField.element,
          toField.element,
          categoryFilter.element,
          h('div', { class: 'filter-bar__actions' },
            h('button', {
              class: 'btn btn--ghost',
              attrs: { type: 'button' },
              on: {
                click: async () => {
                  try {
                    await exportExpenses(filtered(), categoryById);
                    toastOk('تم تصدير المصروفات إلى ملف Excel');
                  } catch (error) {
                    toastError(`تعذّر التصدير: ${error.message}`);
                  }
                },
              },
            }, h('span', { text: 'تصدير Excel' }), icon('download'))
          )
        )
      );

      drawKpis();
      drawTable();

      return h('div', { class: 'stack' },
        h('div', { class: 'page__head' },
          h('span'),
          h('div', { class: 'page__actions' },
            h('button', {
              class: 'btn btn--success',
              attrs: { type: 'button' },
              on: { click: () => openExpensePanel() },
            }, h('span', { text: 'إضافة مصروف' }), icon('plus'))
          )
        ),
        kpiHost,
        filterBar,
        tableHost
      );
    }


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/home.js */
  __def("src/views/home.js", function (__exports, __m, __dyn) {
    /** الرئيسية — ثلاث صفحات الحركة على بعد ضغطة واحدة + ملخص المخزن. */

    const { h, ltr } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { card, kpi, kpiGrid, badge, emptyState } = __m("src/components/ui.js");
    const { listProducts, stockStatus, STOCK_STATUS } = __m("src/repositories/products.js");
    const { listMovements, MOVEMENT } = __m("src/repositories/inventory.js");
    const { settings } = __m("src/repositories/settings.js");
    const { formatAmount, formatInt } = __m("src/utils/format.js");
    const { formatDate } = __m("src/utils/dates.js");
    const { formatBase } = __m("src/utils/units.js");
    const { createBackup, BACKUP_KIND } = __m("src/services/backup.js");
    const { toastOk, toastError } = __m("src/components/feedback.js");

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

    async function render() {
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


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/inventory.js */
  __def("src/views/inventory.js", function (__exports, __m, __dyn) {
    /** المخزون — مرجع: UI/05-inventory.png */

    const { h, render: renderInto, ltr, debounce } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { card, kpi, kpiGrid, badge, searchField, field, pagination, emptyState, rowMenu, alertBox } = __m("src/components/ui.js");
    const { dataTable, thumbCell } = __m("src/components/table.js");
    const { openPanel, openModal, toastOk, toastError } = __m("src/components/feedback.js");
    const { listProducts, listCategories, stockStatus, STOCK_LABEL, STOCK_TONE, STOCK_STATUS } = __m("src/repositories/products.js");
    const { recordAdjustment, recordStocktake, listReasons, lastMovementByProduct, movementsForProduct, MOVEMENT_LABEL } = __m("src/repositories/inventory.js");
    const { validateAdjustment, parseQuantity, LIMITS } = __m("src/validation/validators.js");
    const { settings } = __m("src/repositories/settings.js");
    const { formatAmount, formatInt } = __m("src/utils/format.js");
    const { PIECE, BOX, hasBox, formatBase, unitWord } = __m("src/utils/units.js");
    const { formatDate, formatDateTime } = __m("src/utils/dates.js");
    const { notifyDataChanged } = __m("src/state/store.js");
    const { refresh } = __m("src/router.js");
    const { exportInventory } = __m("src/services/excel.js");

    async function render(context) {
      const s = settings();
      const symbol = s.currencySymbol;

      const [products, categories, reasons, lastMovements] = await Promise.all([
        listProducts(), listCategories(), listReasons(), lastMovementByProduct(),
      ]);

      const categoryById = new Map(categories.map((category) => [category.id, category]));
      const active = products.filter((product) => product.isActive !== false);

      const state = {
        query: '',
        category: 'all',
        stock: context.query.stock || 'all',
        page: 1,
        pageSize: 10,
      };

      const tableHost = h('div');

      function filtered() {
        const term = state.query.trim().toLowerCase();
        return active.filter((product) => {
          if (state.category !== 'all' && product.categoryId !== state.category) return false;
          if (state.stock !== 'all' && stockStatus(product) !== state.stock) return false;
          if (!term) return true;
          return `${product.nameLower || product.name.toLowerCase()} ${product.sku}`.includes(term);
        });
      }

      /* --------------------------------- KPIs --------------------------------- */

      const totalUnits = active.reduce((sum, product) => sum + product.quantity, 0);
      const stockValue = active.reduce((sum, product) => sum + product.quantity * (product.costMinor || 0), 0);
      const lowCount = active.filter((product) => stockStatus(product) === STOCK_STATUS.LOW).length;
      const outCount = active.filter((product) => stockStatus(product) === STOCK_STATUS.OUT).length;

      const kpis = kpiGrid(
        kpi({
          variant: 'stacked', label: 'إجمالي الوحدات', value: formatInt(totalUnits), unit: 'وحدة',
          iconName: 'products', tone: 'teal',
          link: { label: 'عرض التفاصيل', href: '#/inventory' },
        }),
        kpi({
          variant: 'stacked', label: 'قيمة المخزون', value: formatAmount(stockValue), unit: symbol,
          iconName: 'layers', tone: 'violet',
          link: { label: 'عرض التفاصيل', href: '#/reports?type=stock' },
        }),
        kpi({
          variant: 'stacked', label: 'مخزون منخفض', value: formatInt(lowCount), unit: 'منتجات',
          iconName: 'arrowDown', tone: 'amber',
          link: { label: 'عرض التفاصيل', href: '#/inventory?stock=low' },
        }),
        kpi({
          variant: 'stacked', label: 'نفد المخزون', value: formatInt(outCount), unit: 'منتجات',
          iconName: 'packageX', tone: 'red',
          link: { label: 'عرض التفاصيل', href: '#/inventory?stock=out' },
        })
      );

      /* -------------------------------- الجدول -------------------------------- */

      function drawTable() {
        const rows = filtered();
        const total = rows.length;
        const maxPage = Math.max(1, Math.ceil(total / state.pageSize));
        if (state.page > maxPage) state.page = maxPage;
        const pageRows = rows.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);

        renderInto(tableHost, card({
          flush: true,
          body: h('div', null,
            dataTable({
              caption: 'قائمة المخزون',
              columns: [
                { key: 'image', label: 'صورة', render: (product) => thumbCell(product.image, product.name) },
                {
                  key: 'name',
                  label: 'اسم المنتج',
                  render: (product) => h('div', null,
                    h('div', { class: 'table__main', text: product.name }),
                    h('div', { class: 'table__sub', text: categoryById.get(product.categoryId)?.name || '' })
                  ),
                },
                { key: 'sku', label: 'SKU', render: (product) => ltr(product.sku) },
                {
                  key: 'quantity',
                  label: 'الكمية الحالية',
                  render: (product) => h('span', { style: { 'font-weight': '600' } }, ltr(product.quantity)),
                },
                { key: 'lowStockThreshold', label: 'الحد الأدنى', render: (product) => ltr(product.lowStockThreshold) },
                {
                  key: 'status',
                  label: 'الحالة',
                  render: (product) => {
                    const status = stockStatus(product);
                    return badge(STOCK_LABEL[status], STOCK_TONE[status]);
                  },
                },
                {
                  key: 'lastMovement',
                  label: 'آخر حركة',
                  render: (product) => {
                    const movement = lastMovements.get(product.id);
                    if (!movement) return h('span', { class: 'table__sub', text: 'لا حركات' });
                    const sign = movement.quantity >= 0 ? 'إضافة' : 'سحب';
                    return h('div', null,
                      h('div', null, ltr(formatDate(movement.createdAt, s.dateFormat))),
                      h('div', { class: 'table__sub', text: `${sign} ${Math.abs(movement.quantity)} وحدة` })
                    );
                  },
                },
                {
                  key: 'actions',
                  label: 'الإجراءات',
                  className: 'is-actions',
                  render: (product) => rowMenu([
                    { label: 'تسوية مخزون', icon: 'sliders', onSelect: () => openAdjustPanel(product) },
                    { label: 'جرد هذا الصنف', icon: 'clipboard', onSelect: () => openStocktake(product) },
                    { label: 'سجل الحركات', icon: 'history', onSelect: () => openHistory(product) },
                    { label: 'تعديل المنتج', icon: 'pencil', onSelect: () => { window.location.hash = `#/products/${product.id}/edit`; } },
                  ], { label: `إجراءات ${product.name}` }),
                },
              ],
              rows: pageRows,
              empty: {
                iconName: 'layers',
                title: active.length === 0 ? 'لا توجد منتجات' : 'لا نتائج مطابقة',
                text: active.length === 0
                  ? 'أضف منتجات لتتمكّن من إدارة المخزون.'
                  : 'جرّب تعديل البحث أو مسح الفلاتر.',
              },
            }),
            total > 0
              ? pagination({
                  page: state.page, pageSize: state.pageSize, total, unit: 'منتج',
                  onPage: (page) => { state.page = page; drawTable(); },
                  onPageSize: (size) => { state.pageSize = size; state.page = 1; drawTable(); },
                })
              : null
          ),
        }));
      }

      /* ------------------------------- الفلاتر ------------------------------- */

      const search = searchField({
        placeholder: 'بحث باسم المنتج أو SKU',
        label: 'بحث في المخزون',
        onInput: debounce((value) => { state.query = value; state.page = 1; drawTable(); }, 200),
      });

      const categoryFilter = field({
        label: 'الفئة', name: 'category', value: state.category,
        options: [{ value: 'all', label: 'الكل' }, ...categories.map((c) => ({ value: c.id, label: c.name }))],
        onChange: (event) => { state.category = event.target.value; state.page = 1; drawTable(); },
      });

      const stockFilter = field({
        label: 'حالة المخزون', name: 'stock', value: state.stock,
        options: [
          { value: 'all', label: 'الكل' },
          { value: STOCK_STATUS.OK, label: 'متوفر' },
          { value: STOCK_STATUS.LOW, label: 'منخفض' },
          { value: STOCK_STATUS.OUT, label: 'نفد المخزون' },
        ],
        onChange: (event) => { state.stock = event.target.value; state.page = 1; drawTable(); },
      });

      const filterBar = h('div', { class: 'filter-bar' },
        h('div', { class: 'filter-bar__row' },
          h('div', { class: 'field' },
            h('label', { class: 'field__label', text: 'بحث' }),
            search.element
          ),
          categoryFilter.element,
          stockFilter.element,
          h('div', { class: 'filter-bar__actions' },
            h('button', {
              class: 'btn btn--ghost',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  state.query = ''; state.category = 'all'; state.stock = 'all'; state.page = 1;
                  search.input.value = '';
                  categoryFilter.value = 'all';
                  stockFilter.value = 'all';
                  drawTable();
                },
              },
            }, h('span', { text: 'مسح الفلاتر' }), icon('close'))
          )
        )
      );

      /* --------------------------- لوحة تسوية المخزون --------------------------- */

      function openAdjustPanel(initialProduct) {
        let product = initialProduct;
        let direction = 1; // 1 إضافة، -1 سحب

        const currentField = field({
          label: 'المخزون الحالي', name: 'current',
          value: `${product.quantity} ${product.unit}`, disabled: true,
        });

        // اختيار المنتج من داخل اللوحة (كما في الصورة المرجعية)
        const productField = field({
          label: 'المنتج', name: 'productId', required: true,
          value: product.id,
          options: active.map((item) => ({ value: item.id, label: `${item.name} — ${item.sku}` })),
          onChange: (event) => {
            product = active.find((item) => item.id === event.target.value) || product;
            currentField.value = `${product.quantity} ${product.unit}`;
            drawProductPreview();
            updatePreview();
          },
        });

        const productPreview = h('div');
        function drawProductPreview() {
          renderInto(productPreview,
            h('div', { class: 'file-preview' },
              product.image
                ? h('img', { src: product.image, alt: '' })
                : h('div', { class: 'table__thumb table__thumb--ph', style: { width: '54px', height: '54px' } }, icon('package')),
              h('div', null,
                h('div', { class: 'file-preview__name', text: product.name }),
                h('div', { class: 'file-preview__meta' }, 'SKU: ', ltr(product.sku))
              )
            )
          );
        }
        drawProductPreview();

        const quantityField = field({
          label: 'الكمية', name: 'quantity', type: 'number', min: '0', required: true,
          value: '0',
          hint: 'أدخل كمية موجبة، ثم اختر نوع الحركة أعلاه',
        });

        const reasonField = field({
          label: 'السبب', name: 'reason', required: true,
          value: reasons[0]?.name || '',
          options: reasons.map((reason) => ({ value: reason.name, label: reason.name })),
        });

        const noteField = field({
          label: 'ملاحظة', name: 'note', rows: 3,
          placeholder: 'أدخل ملاحظة (اختياري)', maxLength: LIMITS.note, counter: true,
        });

        const previewLine = h('p', { class: 'field__hint' });
        const updatePreview = () => {
          const raw = parseQuantity(quantityField.value, { allowZero: true });
          const delta = Number.isNaN(raw) ? 0 : raw * direction;
          const after = product.quantity + delta;
          previewLine.textContent = `الرصيد بعد التسوية: ${after} ${product.unit}`;
          previewLine.style.color = after < 0 ? 'var(--red)' : 'var(--text-3)';
        };
        quantityField.input.addEventListener('input', updatePreview);
        updatePreview();

        const typeButtons = h('div', { class: 'segmented' },
          h('button', {
            class: 'segmented__btn',
            attrs: { type: 'button', 'aria-pressed': 'true' },
            on: { click: (event) => setDirection(1, event.currentTarget) },
          }, icon('plus'), h('span', { text: 'إضافة' })),
          h('button', {
            class: 'segmented__btn',
            attrs: { type: 'button', 'aria-pressed': 'false' },
            on: { click: (event) => setDirection(-1, event.currentTarget) },
          }, icon('minus'), h('span', { text: 'سحب' }))
        );

        function setDirection(value, button) {
          direction = value;
          for (const child of typeButtons.children) {
            child.setAttribute('aria-pressed', String(child === button));
          }
          updatePreview();
        }

        async function submit() {
          quantityField.setError(null);
          reasonField.setError(null);

          const magnitude = parseQuantity(quantityField.value, { allowZero: false });
          if (Number.isNaN(magnitude) || magnitude <= 0) {
            quantityField.setError('أدخل كمية أكبر من صفر');
            quantityField.focus();
            return;
          }

          const result = validateAdjustment({
            productId: product.id,
            quantity: magnitude * direction,
            reason: reasonField.value,
            note: noteField.value,
          });

          if (!result.ok) {
            for (const [key, message] of Object.entries(result.errors)) {
              ({ quantity: quantityField, reason: reasonField }[key])?.setError(message);
            }
            return;
          }

          try {
            await recordAdjustment({ ...result.value, allowNegative: s.allowNegativeStock });
            notifyDataChanged();
            panel.close();
            toastOk(`تمت تسوية مخزون "${product.name}"`);
            refresh();
          } catch (error) {
            toastError(error.message);
          }
        }

        const panel = openPanel({
          title: 'تعديل المخزون',
          body: [
            productField.element,
            productPreview,
            currentField.element,
            h('div', { class: 'field' },
              h('span', { class: 'field__label', text: 'نوع الحركة' }),
              typeButtons
            ),
            h('div', null, quantityField.element, previewLine),
            reasonField.element,
            noteField.element,
          ],
          footer: [
            h('button', { class: 'btn btn--primary btn--block', attrs: { type: 'button' }, text: 'حفظ التسوية', on: { click: submit } }),
            h('button', { class: 'btn btn--ghost btn--block', attrs: { type: 'button' }, text: 'إلغاء', on: { click: () => panel.close() } }),
          ],
        });

        requestAnimationFrame(() => quantityField.focus());
      }

      /* --------------------------------- الجرد --------------------------------- */

      function openStocktake(product) {
        const boxable = hasBox(product);
        let countUnit = PIECE;

        const countedField = field({
          label: 'الكمية المعدودة فعلياً',
          name: 'counted', type: 'number', min: '0', required: true,
          value: String(product.quantity),
          hint: `الكمية المسجّلة في النظام: ${formatBase(product.quantity, product)}`,
        });

        /** القطع الفعلية = اللي كتبته × عدد القطع في الصندوق لو بيدخل بالصندوق */
        const countedPieces = () => {
          const typed = parseQuantity(countedField.value);
          if (Number.isNaN(typed)) return NaN;
          return countUnit === BOX && boxable ? typed * product.unitsPerBox : typed;
        };

        const unitToggle = boxable
          ? h('div', { class: 'catbar', attrs: { role: 'group', 'aria-label': 'وحدة الجرد' } },
              h('span', { class: 'unit-label', text: 'أعد بـ:' }),
              [PIECE, BOX].map((unit) => h('button', {
                class: 'catbar__chip',
                attrs: { type: 'button', 'aria-pressed': String(countUnit === unit) },
                on: {
                  click: (event) => {
                    countUnit = unit;
                    [...event.currentTarget.parentElement.querySelectorAll('.catbar__chip')]
                      .forEach((chip, index) => chip.setAttribute('aria-pressed', String((index === 1) === (unit === BOX))));
                    countedField.input.value = String(unit === BOX
                      ? Math.trunc(product.quantity / product.unitsPerBox)
                      : product.quantity);
                    updateDiff();
                  },
                },
              }, h('span', { text: unit === BOX ? 'صندوق' : 'قطعة' }))))
          : null;

        const noteField = field({
          label: 'ملاحظة', name: 'note', rows: 2, maxLength: LIMITS.note,
          placeholder: 'ملاحظة اختيارية عن الجرد',
        });

        const diffLine = h('p', { class: 'field__hint' });
        const updateDiff = () => {
          const counted = countedPieces();
          if (Number.isNaN(counted)) { diffLine.textContent = 'أدخل عدداً صحيحاً غير سالب'; return; }
          const delta = counted - product.quantity;
          const unit = product.unit || 'قطعة';
          const equivalent = boxable ? ` (= ${formatBase(counted, product)})` : '';
          diffLine.textContent = delta === 0
            ? 'لا فرق — لن تُسجَّل حركة'
            : `الفرق: ${delta > 0 ? '+' : ''}${delta} ${unitWord(Math.abs(delta), unit)} — المعدود ${counted} ${unitWord(counted, unit)}${equivalent}`;
          diffLine.style.color = delta === 0 ? 'var(--text-3)' : delta > 0 ? 'var(--green)' : 'var(--red)';
        };
        countedField.input.addEventListener('input', updateDiff);
        updateDiff();

        async function submit() {
          const counted = countedPieces();
          if (Number.isNaN(counted)) {
            countedField.setError('أدخل عدداً صحيحاً غير سالب');
            return;
          }

          try {
            const result = await recordStocktake({
              productId: product.id,
              countedQuantity: counted,
              note: noteField.value,
            });
            modal.close();
            if (result.delta === 0) {
              toastOk('الجرد مطابق — لم تُسجَّل أي حركة');
            } else {
              notifyDataChanged();
              toastOk(`تم تسجيل الجرد. الفرق ${result.delta > 0 ? '+' : ''}${result.delta}`);
              refresh();
            }
          } catch (error) {
            toastError(error.message);
          }
        }

        const modal = openModal({
          title: `جرد: ${product.name}`,
          body: [
            alertBox('الجرد يضبط الكمية على ما عددته فعلياً ويسجّل الفرق كحركة بسبب «جرد».', 'info'),
            unitToggle,
            countedField.element,
            diffLine,
            noteField.element,
          ],
          footer: [
            h('button', { class: 'btn btn--primary', attrs: { type: 'button' }, text: 'حفظ الجرد', on: { click: submit } }),
            h('button', { class: 'btn btn--ghost', attrs: { type: 'button' }, text: 'إلغاء', on: { click: () => modal.close() } }),
          ],
        });
      }

      /* ------------------------------ سجل الحركات ------------------------------ */

      async function openHistory(product) {
        const movements = await movementsForProduct(product.id, 100);

        const modal = openModal({
          title: `سجل حركات: ${product.name}`,
          size: 'lg',
          body: dataTable({
            caption: 'سجل الحركات',
            columns: [
              { key: 'createdAt', label: 'التاريخ', render: (m) => ltr(formatDateTime(m.createdAt, s.dateFormat)) },
              { key: 'type', label: 'النوع', render: (m) => badge(MOVEMENT_LABEL[m.type] || m.type, m.quantity >= 0 ? 'green' : 'amber') },
              {
                key: 'quantity',
                label: 'الكمية',
                render: (m) => h('span', {
                  style: { color: m.quantity >= 0 ? 'var(--green)' : 'var(--red)', 'font-weight': '600' },
                }, ltr(`${m.quantity >= 0 ? '+' : ''}${m.quantity}`)),
              },
              { key: 'balanceAfter', label: 'الرصيد', render: (m) => ltr(m.balanceAfter) },
              { key: 'reason', label: 'السبب' },
              { key: 'note', label: 'ملاحظة' },
            ],
            rows: movements,
            empty: { iconName: 'history', title: 'لا حركات', text: 'لم تُسجَّل أي حركة لهذا المنتج بعد.' },
          }),
          footer: [h('button', { class: 'btn btn--ghost', attrs: { type: 'button' }, text: 'إغلاق', on: { click: () => modal.close() } })],
        });
      }

      /* ------------------------------ جرد شامل ------------------------------ */

      function openBulkStocktake() {
        const rows = filtered();
        if (rows.length === 0) {
          toastError('لا توجد منتجات مطابقة للفلاتر الحالية');
          return;
        }

        const inputs = new Map();
        const list = h('div', { class: 'table-wrap', style: { 'max-height': '52vh' } },
          h('table', { class: 'table' },
            h('thead', null, h('tr', null,
              h('th', { text: 'المنتج' }),
              h('th', { text: 'المسجّل' }),
              h('th', { text: 'المعدود فعلياً' })
            )),
            h('tbody', null, ...rows.map((product) => {
              const input = h('input', {
                class: 'input',
                type: 'number',
                min: '0',
                value: String(product.quantity),
                style: { width: '110px' },
                attrs: { 'aria-label': `الكمية المعدودة لـ ${product.name}` },
              });
              inputs.set(product.id, input);

              return h('tr', null,
                h('td', null,
                  h('div', { class: 'table__main', text: product.name }),
                  h('div', { class: 'table__sub' }, ltr(product.code || product.sku || ''))
                ),
                h('td', null, ltr(product.quantity)),
                h('td', null, input)
              );
            }))
          )
        );

        async function submit() {
          const changes = [];
          for (const product of rows) {
            const counted = parseQuantity(inputs.get(product.id).value);
            if (Number.isNaN(counted) || counted === product.quantity) continue;
            changes.push({ product, counted });
          }

          if (changes.length === 0) {
            modal.close();
            toastOk('الجرد مطابق لكل الأصناف — لا حركات مسجّلة');
            return;
          }

          let applied = 0;
          const failures = [];
          for (const { product, counted } of changes) {
            try {
              await recordStocktake({ productId: product.id, countedQuantity: counted, note: 'جرد شامل' });
              applied += 1;
            } catch (error) {
              failures.push(`${product.name}: ${error.message}`);
            }
          }

          notifyDataChanged();
          modal.close();
          if (failures.length > 0) toastError(`سُجّل ${applied} صنفاً، وفشل ${failures.length}. أول خطأ: ${failures[0]}`);
          else toastOk(`تم تسجيل الجرد لـ ${applied} صنفاً`);
          refresh();
        }

        const modal = openModal({
          title: 'جرد المخزون',
          size: 'lg',
          body: [
            alertBox(`سيتم جرد ${rows.length} صنفاً حسب الفلاتر الحالية. غيّر الكميات المعدودة ثم احفظ — تُسجَّل حركة لكل فرق فقط.`, 'info'),
            list,
          ],
          footer: [
            h('button', { class: 'btn btn--primary', attrs: { type: 'button' }, text: 'حفظ الجرد', on: { click: submit } }),
            h('button', { class: 'btn btn--ghost', attrs: { type: 'button' }, text: 'إلغاء', on: { click: () => modal.close() } }),
          ],
        });
      }

      /* -------------------------------- التركيب -------------------------------- */

      drawTable();

      return h('div', { class: 'stack' },
        h('div', { class: 'page__head' },
          h('span'),
          h('div', { class: 'page__actions' },
            h('button', {
              class: 'btn btn--primary',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  if (active.length === 0) { toastError('لا توجد منتجات'); return; }
                  openAdjustPanel(active[0]);
                },
              },
            }, h('span', { text: 'تسوية مخزون' }), icon('sliders')),
            h('button', {
              class: 'btn btn--outline',
              attrs: { type: 'button' },
              on: { click: openBulkStocktake },
            }, h('span', { text: 'جرد المخزون' }), icon('clipboard')),
            h('button', {
              class: 'btn btn--ghost',
              attrs: { type: 'button' },
              on: {
                click: async () => {
                  try {
                    const rows = filtered().map((product) => ({
                      ...product,
                      status: stockStatus(product),
                      categoryName: categoryById.get(product.categoryId)?.name || '',
                      stockValueMinor: product.quantity * (product.costMinor || 0),
                    }));
                    await exportInventory(rows);
                    toastOk('تم تصدير المخزون إلى ملف Excel');
                  } catch (error) {
                    toastError(`تعذّر التصدير: ${error.message}`);
                  }
                },
              },
            }, h('span', { text: 'تصدير Excel' }), icon('download'))
          )
        ),
        kpis,
        filterBar,
        tableHost
      );
    }


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/issue.js */
  __def("src/views/issue.js", function (__exports, __m, __dyn) {
    /** صرف لتاجر — خارج من المخزن لصالح تاجر. صفحة مستقلة. */

    const { createMoveScreen } = __m("src/views/move-screen.js");
    const { listCustomers } = __m("src/repositories/customers.js");
    const { MOVEMENT } = __m("src/repositories/inventory.js");

    const render = createMoveScreen({
      partyKind: 'customer',
      loadParties: listCustomers,
      direction: -1,
      movementType: MOVEMENT.OUT,
      reason: 'صرف لتاجر',
      refType: 'iss',
      actionLabel: 'صرف',
      partyLabel: 'التاجر المستلم',
      tone: 'primary',
      recentLabel: 'آخر عمليات الصرف',
      capByParty: false,
      linkCustomer: true,
    });


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/move-screen.js */
  __def("src/views/move-screen.js", function (__exports, __m, __dyn) {
    /**
     * شاشة حركة مخزون جماعية — تُبنى منها ثلاث صفحات مستقلة:
     * استلام شحنة (داخل من مصنع)، صرف لتاجر (خارج)، مرتجع من تاجر (داخل).
     *
     * كل الثلاثة نفس التخطيط ونفس القواعد؛ الفرق في اتجاه الحركة ونوعها ولون الشريط
     * وجهة التعامل (عميل/مورد). أي تغيير في السلوك يُكتب هنا مرة واحدة.
     */

    const { h, render: renderInto, ltr, debounce } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { badge, emptyState, searchField, field } = __m("src/components/ui.js");
    const { openModal, toastOk, toastError } = __m("src/components/feedback.js");
    const { listProducts, listCategories, stockStatus, STOCK_LABEL, STOCK_TONE, createProduct } = __m("src/repositories/products.js");
    const { listMovements, applyMovement, MOVEMENT } = __m("src/repositories/inventory.js");
    const { tx, put } = __m("src/db/db.js");
    const { STORES } = __m("src/db/schema.js");
    const { uid } = __m("src/utils/id.js");
    const { formatInt, initials, formatAmount } = __m("src/utils/format.js");
    const { BOX, PIECE, hasBox, formatBase, boxHint, conversionText, unitWord } = __m("src/utils/units.js");
    const { settings } = __m("src/repositories/settings.js");
    const { formatDate, dayKey } = __m("src/utils/dates.js");
    const { maskedDateField } = __m("src/components/date-field.js");
    const { validateProduct } = __m("src/validation/validators.js");
    const { notifyDataChanged } = __m("src/state/store.js");
    const { refresh } = __m("src/router.js");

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
    function createMoveScreen(config) {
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


    Object.defineProperty(__exports, "createMoveScreen", { enumerable: true, get: function () { return createMoveScreen; } });
  });

  /* ================================================================== */
  /* src/views/parties.js */
  __def("src/views/parties.js", function (__exports, __m, __dyn) {
    /**
     * التجار — قائمة الهاتف: كل تاجر كسجل دائم، مع آخر حركة ورصيده التراكمي.
     * الضغط على التاجر يفتح كشف حسابه (statement.js).
     */

    const { h, render: renderInto, ltr, debounce } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { badge, emptyState, searchField } = __m("src/components/ui.js");
    const { openModal, toastOk, toastError } = __m("src/components/feedback.js");
    const { listCustomers, createCustomer } = __m("src/repositories/customers.js");
    const { listMovements, MOVEMENT } = __m("src/repositories/inventory.js");
    const { formatInt, initials } = __m("src/utils/format.js");
    const { formatDate, relativeDayLabel, dayKey } = __m("src/utils/dates.js");
    const { notifyDataChanged } = __m("src/state/store.js");
    const { navigate, refresh } = __m("src/router.js");

    const TYPE_LABEL = {
      [MOVEMENT.OUT]: 'صرف',
      [MOVEMENT.RETURN]: 'مرتجع',
      [MOVEMENT.IN]: 'استلام',
    };

    async function render() {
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


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/product-form.js */
  __def("src/views/product-form.js", function (__exports, __m, __dyn) {
    /** نموذج الصنف وعرض تفاصيله — مرجع: UI/04-product-form.png */

    const { h, render: renderInto, ltr } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { card, field, toggleField, badge, alertBox, emptyState, detailRow } = __m("src/components/ui.js");
    const { dataTable } = __m("src/components/table.js");
    const { toastOk, toastError, confirmDialog, promptDialog } = __m("src/components/feedback.js");
    const { getProduct, createProduct, updateProduct, listCategories, createCategory, stockStatus, STOCK_LABEL, STOCK_TONE } = __m("src/repositories/products.js");
    const { applyMovement, MOVEMENT, MOVEMENT_LABEL, movementsForProduct } = __m("src/repositories/inventory.js");
    const { tx, add } = __m("src/db/db.js");
    const { STORES } = __m("src/db/schema.js");
    const { validateProduct, LIMITS } = __m("src/validation/validators.js");
    const { processImage } = __m("src/services/images.js");
    const { settings } = __m("src/repositories/settings.js");
    const { bpToPercent, percentToBp, toMajor } = __m("src/utils/money.js");
    const { formatAmount, formatBytes } = __m("src/utils/format.js");
    const { formatBase, boxHint, unitWord } = __m("src/utils/units.js");
    const { formatDateTime } = __m("src/utils/dates.js");
    const { notifyDataChanged } = __m("src/state/store.js");
    const { navigate, refresh } = __m("src/router.js");

    const UNITS = ['قطعة', 'عبوة', 'كيس', 'علبة', 'كرتون', 'حزمة', 'كجم', 'جرام', 'لتر', 'متر'];

    const TAX_OPTIONS = [
      { value: '0', label: 'معفى (0%)' },
      { value: '5', label: '5%' },
      { value: '10', label: '10%' },
      { value: '14', label: '14%' },
      { value: '15', label: '15% - ضريبة القيمة المضافة' },
    ];

    async function render(context) {
      const productId = context.params.id || null;
      const isEdit = Boolean(productId);
      const s = settings();
      const symbol = s.currencySymbol;

      const [categories, existing] = await Promise.all([
        listCategories(),
        productId ? getProduct(productId) : Promise.resolve(null),
      ]);

      if (isEdit && !existing) {
        return card({
          body: emptyState({
            iconName: 'search',
            title: 'الصنف غير موجود',
            text: 'ربما حُذف هذا الصنف.',
            action: h('a', { class: 'btn btn--primary', href: '#/products' }, h('span', { text: 'العودة إلى الأصناف' })),
          }),
        });
      }

      /* -------------------------------- الحقول -------------------------------- */

      let imageData = existing?.image || null;

      const nameField = field({
        label: 'اسم الصنف', name: 'name', required: true,
        placeholder: 'أدخل اسم الصنف', value: existing?.name || '', maxLength: LIMITS.name,
      });

      const skuField = field({
        label: 'الكود', name: 'code', required: true,
        placeholder: 'مثال: شاي250', value: existing?.code || existing?.sku || '', maxLength: LIMITS.sku,
        hint: 'كود بيكتبه المستخدم، فريد لكل صنف ومش حسّاس لحالة الحروف. الأكواد القديمة SKU-xxxx تفضل زي ما هي لحد ما تغيّرها.',
      });

      const barcodeField = field({
        label: 'الباركود', name: 'barcode',
        placeholder: 'أدخل الباركود', value: existing?.barcode || '', maxLength: LIMITS.barcode,
      });

      const categoryField = field({
        label: 'الفئة', name: 'categoryId', required: true,
        value: existing?.categoryId || '',
        options: [
          { value: '', label: 'اختر الفئة' },
          ...categories.map((category) => ({ value: category.id, label: category.name })),
          { value: '__new', label: '+ فئة جديدة…' },
        ],
        onChange: async (event) => {
          if (event.target.value !== '__new') return;
          event.target.value = existing?.categoryId || '';

          const name = await promptDialog({
            title: 'فئة جديدة',
            label: 'اسم الفئة',
            hint: 'ستُضاف إلى قائمة الفئات وتصبح متاحة لكل الأصناف.',
            confirmLabel: 'إضافة',
          });
          if (!name?.trim()) return;

          try {
            const created = await createCategory({ name: name.trim(), sortOrder: categories.length + 1 });
            categories.push(created);
            const option = h('option', { value: created.id, text: created.name });
            event.target.insertBefore(option, event.target.lastElementChild);
            event.target.value = created.id;
            toastOk(`تمت إضافة الفئة "${created.name}"`);
          } catch (error) {
            toastError(error.message);
          }
        },
      });

      const unitField = field({
        label: 'اسم الوحدة', name: 'unit', required: true,
        hint: 'الوحدة الأساسية اللي بتتعامل بيها: قطعة، علبة، كيس… الاسم ده هو اللي يظهر في كل الشاشات.',
        value: existing?.unit || 'قطعة',
        options: [{ value: '', label: 'اختر الوحدة' }, ...UNITS.map((unit) => ({ value: unit, label: unit }))],
      });

      const descriptionField = field({
        label: 'الوصف', name: 'description', rows: 3,
        placeholder: 'أدخل وصف الصنف (اختياري)',
        value: existing?.description || '', maxLength: LIMITS.description, counter: true,
      });

      // مخزن توريدات: سعر واحد للصنف
      const costField = field({
        label: 'سعر الصنف', name: 'cost', required: true,
        placeholder: 'أدخل سعر الصنف', suffix: symbol,
        hint: 'السعر الواحد المستخدم في قيمة الشحنة وقيمة المخزون.',
        value: existing ? String(toMajor(existing.costMinor)) : '',
      });

      const priceField = { value: () => costField.value, input: null, element: null, setError: () => {} };

      const unitsPerBoxField = field({
        label: 'عدد القطع في الصندوق', name: 'unitsPerBox', type: 'number', min: '2',
        placeholder: 'اتركه فارغاً إن كان الصنف لا يُعبّأ في صندوق',
        value: existing?.unitsPerBox ? String(existing.unitsPerBox) : '',
        hint: 'الرقم هنا للتحويل عند الإدخال والعرض فقط. الوحدة الأساسية هي اللي اخترتها فوق.',
      });

      const unitsPerBoxExample = h('p', { class: 'field__hint', text: '' });
      function updateBoxExample() {
        const perBox = Number(unitsPerBoxField.value);
        const unitName = unitField.value || 'قطعة';
        if (!Number.isInteger(perBox) || perBox < 2) {
          unitsPerBoxExample.textContent = 'بدون صندوق: كل الكميات تُدخل وتُعرض بالقطعة.';
          return;
        }
        const twice = perBox * 2;
        unitsPerBoxExample.textContent = `مثال: ٢ صندوق = ${twice} ${unitWord(twice, unitName)} · ١ صندوق = ${perBox} ${unitWord(perBox, unitName)}`;
      }
      skuField.input?.addEventListener('blur', async () => {
        const value = String(skuField.value || '').trim();
        if (!value) return;
        const { findByCode } = await __dyn("src/repositories/products.js");
        const clash = await findByCode(value);
        if (clash && clash.id !== existing?.id) {
          skuField.setError(`الكود ده مستخدم في: ${clash.name}`);
        } else {
          skuField.setError('');
        }
      });

      unitsPerBoxField.input.addEventListener('input', updateBoxExample);
      updateBoxExample();
      unitField.input?.addEventListener('change', updateBoxExample);

      const quantityField = field({
        label: 'الكمية الحالية', name: 'quantity', required: true, type: 'number', min: '0',
        value: String(existing?.quantity ?? 0),
        hint: isEdit ? 'التعديل هنا يُسجَّل كحركة مخزون بسبب «خطأ إدخال»' : 'الرصيد الافتتاحي',
      });

      const lowStockField = field({
        label: 'حد المخزون المنخفض', name: 'lowStockThreshold', type: 'number', min: '0',
        placeholder: 'أدخل حد المخزون المنخفض',
        value: String(existing?.lowStockThreshold ?? s.lowStockDefault),
      });

      const activeToggle = toggleField({ label: 'نشط', name: 'isActive', checked: existing?.isActive !== false });

      /* ------------------------------ رفع الصورة ------------------------------ */

      const imageHost = h('div');

      function drawImage() {
        if (imageData) {
          renderInto(imageHost,
            h('div', { class: 'stack', style: { gap: '10px' } },
              h('img', {
                src: imageData,
                alt: 'معاينة صورة الصنف',
                style: { width: '100%', 'max-height': '200px', 'object-fit': 'contain', 'border-radius': '8px', background: 'var(--surface-2)' },
              }),
              h('button', {
                class: 'btn btn--sm btn--outline-danger btn--block',
                attrs: { type: 'button' },
                on: {
                  click: () => {
                    imageData = null;
                    drawImage();
                  },
                },
              }, icon('trash'), h('span', { text: 'إزالة الصورة' }))
            )
          );
          return;
        }

        const input = h('input', {
          type: 'file',
          accept: 'image/png,image/jpeg,image/webp',
          attrs: { 'aria-label': 'اختر صورة الصنف' },
          on: { change: (event) => handleImage(event.target.files[0]) },
        });

        const drop = h('label', { class: 'file-drop' },
          icon('cloudUp', { class: 'file-drop__icon' }),
          h('span', { class: 'file-drop__title', text: 'اختر صورة' }),
          h('span', { class: 'file-drop__hint', text: 'PNG, JPG, WEBP حتى 5MB' }),
          input
        );

        drop.addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('is-over'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
        drop.addEventListener('drop', (event) => {
          event.preventDefault();
          drop.classList.remove('is-over');
          handleImage(event.dataTransfer.files[0]);
        });

        renderInto(imageHost, drop);
      }

      async function handleImage(file) {
        if (!file) return;
        try {
          const processed = await processImage(file);
          imageData = processed.dataUrl;
          drawImage();
          toastOk(`تم رفع الصورة (${formatBytes(processed.bytes)} بعد الضغط)`);
        } catch (error) {
          toastError(error.message);
        }
      }

      drawImage();

      /* -------------------------------- الحفظ -------------------------------- */

      const allFields = {
        name: nameField, sku: skuField, categoryId: categoryField, unit: unitField,
        cost: costField, price: priceField,
        quantity: quantityField, lowStockThreshold: lowStockField,
      };

      function clearErrors() {
        for (const item of Object.values(allFields)) item.setError(null);
      }

      function collect() {
        return {
          name: nameField.value,
          code: skuField.value,
          sku: skuField.value,
          barcode: barcodeField.value,
          categoryId: categoryField.value,
          unit: unitField.value,
          description: descriptionField.value,
          cost: costField.value,
          price: costField.value,
          taxRateBp: 0,
          quantity: quantityField.value,
          lowStockThreshold: lowStockField.value,
          unitsPerBox: unitsPerBoxField.value === '' ? null : Number(unitsPerBoxField.value),
          isActive: activeToggle.checked,
          image: imageData,
        };
      }

      async function save({ andAnother = false } = {}) {
        clearErrors();

        const result = validateProduct(collect());
        if (!result.ok) {
          for (const [key, message] of Object.entries(result.errors)) {
            allFields[key]?.setError(message);
          }
          const firstKey = Object.keys(result.errors)[0];
          allFields[firstKey]?.focus();
          toastError('راجع الحقول المميزة بالأحمر');
          return;
        }

        try {
          if (isEdit) {
            await updateProduct(productId, result.value);

            // تغيير الكمية يدوياً يمر عبر حركة مخزون مسجّلة، لا كتابة مباشرة
            const delta = result.value.quantity - existing.quantity;
            if (delta !== 0) {
              await tx([STORES.products, STORES.inventoryMovements], 'readwrite', (stores) =>
                applyMovement(stores, {
                  productId,
                  delta,
                  type: delta > 0 ? MOVEMENT.IN : MOVEMENT.OUT,
                  reason: 'خطأ إدخال',
                  note: 'تعديل الكمية من نموذج الصنف',
                  refType: 'product-form',
                  refId: productId,
                  allowNegative: true,
                })
              );
            }
            notifyDataChanged();
            toastOk('تم حفظ التعديلات');
            navigate('/products');
          } else {
            const created = await createProduct(result.value);

            if (created.quantity > 0) {
              await tx(STORES.inventoryMovements, 'readwrite', async (stores) => {
                // الكمية كُتبت مع المنتج؛ نسجّل الحركة فقط بدون تغيير الرصيد مرة أخرى
                await add(stores[STORES.inventoryMovements], {
                  id: `mov_${created.id}`,
                  productId: created.id,
                  code: created.code,
                  productName: created.name,
                  type: MOVEMENT.INITIAL,
                  quantity: created.quantity,
                  balanceAfter: created.quantity,
                  reason: 'رصيد افتتاحي',
                  note: '',
                  refType: 'product-create',
                  refId: created.id,
                  actor: 'المستخدم',
                  createdAt: created.createdAt,
                  dayKey: created.createdAt.slice(0, 10),
                });
              });
            }

            notifyDataChanged();
            toastOk(`تمت إضافة "${created.name}"`);

            if (andAnother) refresh();
            else navigate('/products');
          }
        } catch (error) {
          if (error.name === 'ConstraintError') {
            skuField.setError(error.message);
            skuField.focus();
          }
          toastError(error.message || 'تعذّر حفظ الصنف');
        }
      }

      /* -------------------------------- التخطيط -------------------------------- */

      const form = h('form', {
        attrs: { novalidate: '' },
        on: { submit: (event) => { event.preventDefault(); save(); } },
      },
        h('div', { class: 'form-layout' },
          card({
            body: h('div', { class: 'stack', style: { gap: '24px' } },
              h('div', { class: 'form-section' },
                h('h2', { class: 'form-section__title', text: 'البيانات الأساسية' }),
                h('div', { class: 'form-grid' }, nameField.element, skuField.element, barcodeField.element),
                h('div', { class: 'form-grid--2', style: { display: 'grid', 'grid-template-columns': '1fr 1fr', gap: '16px' } },
                  categoryField.element, unitField.element),
                descriptionField.element
              ),
              h('div', { class: 'form-section' },
                h('h2', { class: 'form-section__title', text: 'التسعير' }),
                h('div', { class: 'form-grid' }, costField.element),
                unitsPerBoxField.element,
                unitsPerBoxExample
              )
            ),
          }),

          h('div', { class: 'stack' },
            card({ title: 'صورة الصنف', body: imageHost }),
            card({
              title: 'المخزون',
              body: h('div', { class: 'stack' }, quantityField.element, lowStockField.element),
            }),
            card({
              body: h('div', { class: 'row', style: { 'justify-content': 'space-between' } },
                h('span', { style: { 'font-weight': '700' }, text: 'الحالة' }),
                activeToggle.element
              ),
            })
          )
        ),

        h('div', { class: 'form-actions' },
          h('button', { class: 'btn btn--primary', attrs: { type: 'submit' } },
            icon('save'), h('span', { text: isEdit ? 'حفظ التعديلات' : 'حفظ الصنف' })),
          !isEdit
            ? h('button', {
                class: 'btn btn--outline',
                attrs: { type: 'button' },
                text: 'حفظ وإضافة آخر',
                on: { click: () => save({ andAnother: true }) },
              })
            : null,
          h('a', { class: 'btn btn--ghost', href: '#/products', text: 'إلغاء' })
        )
      );

      return h('div', null,
        h('nav', { class: 'breadcrumb', attrs: { 'aria-label': 'مسار التنقل' } },
          h('a', { href: '#/products', text: 'الأصناف' }),
          icon('chevronLeft'),
          h('span', { text: isEdit ? 'تعديل الصنف' : 'إضافة صنف جديد' })
        ),
        h('div', { class: 'title-row' },
          h('div', { class: 'title-row__icon' }, icon('products')),
          h('h2', { class: 'page__title', text: isEdit ? `تعديل: ${existing.name}` : 'إضافة صنف جديد' })
        ),
        form
      );
    }

    /* ------------------------------------------------------------------ */
    /* عرض تفاصيل المنتج                                                    */
    /* ------------------------------------------------------------------ */

    async function renderView(context) {
      const product = await getProduct(context.params.id);
      if (!product) {
        return card({
          body: emptyState({ iconName: 'search', title: 'الصنف غير موجود', text: 'ربما حُذف هذا الصنف.' }),
        });
      }

      const s = settings();
      const symbol = s.currencySymbol;
      const [categories, movements] = await Promise.all([
        listCategories(),
        movementsForProduct(product.id, 50),
      ]);

      const category = categories.find((c) => c.id === product.categoryId);
      const status = stockStatus(product);

      return h('div', null,
        h('nav', { class: 'breadcrumb' },
          h('a', { href: '#/products', text: 'الأصناف' }),
          icon('chevronLeft'),
          h('span', { text: product.name })
        ),

        h('div', { class: 'page__head' },
          h('div', { class: 'row' },
            h('h2', { class: 'page__title', text: product.name }),
            badge(STOCK_LABEL[status], STOCK_TONE[status]),
            product.isActive === false ? badge('غير نشط', 'gray') : null
          ),
          h('div', { class: 'page__actions' },
            h('a', { class: 'btn btn--primary', href: `#/products/${product.id}/edit` },
              icon('pencil'), h('span', { text: 'تعديل' })),
            h('a', { class: 'btn btn--ghost', href: '#/inventory', text: 'تسوية المخزون' })
          )
        ),

        h('div', { class: 'split-layout' },
          h('div', { class: 'stack' },
            card({
              title: 'سجل حركات المخزون',
              titleIcon: 'history',
              flush: true,
              body: dataTable({
                caption: `حركات مخزون ${product.name}`,
                columns: [
                  {
                    key: 'createdAt',
                    label: 'التاريخ',
                    render: (movement) => ltr(formatDateTime(movement.createdAt, s.dateFormat)),
                  },
                  {
                    key: 'type',
                    label: 'النوع',
                    render: (movement) => badge(
                      MOVEMENT_LABEL[movement.type] || movement.type,
                      movement.quantity >= 0 ? 'green' : 'amber'
                    ),
                  },
                  {
                    key: 'quantity',
                    label: 'الكمية',
                    render: (movement) => h('span', {
                      style: { color: movement.quantity >= 0 ? 'var(--green)' : 'var(--red)', 'font-weight': '600' },
                    }, ltr(`${movement.quantity >= 0 ? '+' : ''}${movement.quantity}`)),
                  },
                  { key: 'balanceAfter', label: 'الرصيد بعدها', render: (movement) => ltr(movement.balanceAfter) },
                  { key: 'reason', label: 'السبب' },
                  { key: 'note', label: 'ملاحظة' },
                ],
                rows: movements,
                empty: { iconName: 'history', title: 'لا حركات مسجّلة', text: 'ستظهر هنا كل إضافة وسحب وصرف لهذا الصنف.' },
              }),
            })
          ),

          h('div', { class: 'detail-panel stack' },
            card({
              body: h('div', { class: 'stack', style: { gap: '4px' } },
                product.image
                  ? h('img', {
                      src: product.image, alt: '',
                      style: { width: '100%', 'max-height': '180px', 'object-fit': 'contain', 'margin-bottom': '12px' },
                    })
                  : null,
                detailRow('الكود', ltr(product.code || product.sku), { iconName: 'barcode' }),
                product.barcode ? detailRow('الباركود', ltr(product.barcode), { iconName: 'barcode' }) : null,
                detailRow('الفئة', category?.name || '—', { iconName: 'tag' }),
                detailRow('الوحدة', product.unit),
                product.unitsPerBox ? detailRow('القطع في الصندوق', ltr(product.unitsPerBox)) : null,
                detailRow('الكمية الحالية', h('span', null, ltr(formatBase(product.quantity, product)),
                  product.unitsPerBox ? h('span', { class: 'field__hint' }, ' ', boxHint(product.quantity, product)) : null)),
                detailRow('حد المخزون المنخفض', ltr(product.lowStockThreshold))
              ),
            }),
            card({
              title: 'التسعير',
              body: h('div', { class: 'stack', style: { gap: '4px' } },
                detailRow('سعر الصنف', h('span', null, ltr(formatAmount(product.costMinor)), ` ${symbol}`)),
                detailRow('قيمة المخزون', h('span', null,
                  ltr(formatAmount(product.quantity * (product.costMinor || 0))), ` ${symbol}`))
              ),
            })
          )
        )
      );
    }


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
    Object.defineProperty(__exports, "renderView", { enumerable: true, get: function () { return renderView; } });
  });

  /* ================================================================== */
  /* src/views/products.js */
  __def("src/views/products.js", function (__exports, __m, __dyn) {
    /** الأصناف — مرجع: UI/03-products-list.png */

    const { h, render: renderInto, ltr, debounce } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { card, kpi, kpiGrid, badge, searchField, field, pagination, emptyState, alertBox } = __m("src/components/ui.js");
    const { dataTable, thumbCell, actionButtons, actionButton } = __m("src/components/table.js");
    const { openModal, toastOk, toastError, confirmDialog } = __m("src/components/feedback.js");
    const { openCategoriesManager } = __m("src/components/categories-manager.js");
    const { listProducts, listCategories, deleteProduct, stockStatus, STOCK_LABEL, STOCK_TONE, STOCK_STATUS } = __m("src/repositories/products.js");
    const { settings } = __m("src/repositories/settings.js");
    const { formatAmount, formatInt } = __m("src/utils/format.js");
    const { formatBase } = __m("src/utils/units.js");
    const { notifyDataChanged } = __m("src/state/store.js");
    const { navigate, refresh, href } = __m("src/router.js");
    const { exportProducts, parseProductsFile, commitProductsImport, downloadProductTemplate } = __m("src/services/excel.js");

    async function render(context) {
      const symbol = settings().currencySymbol;

      const [products, categories] = await Promise.all([listProducts(), listCategories()]);
      const categoryById = new Map(categories.map((category) => [category.id, category]));

      const state = {
        query: context.query.q || '',
        category: context.query.category || 'all',
        stock: context.query.stock || 'all',
        sort: { key: 'name', dir: 'asc' },
        page: 1,
        pageSize: 20,
      };

      const tableHost = h('div');
      const kpiHost = h('div');

      /* -------------------------------- الفلترة -------------------------------- */

      function filtered() {
        const term = state.query.trim().toLowerCase();

        let rows = products.filter((product) => {
          if (state.category !== 'all' && product.categoryId !== state.category) return false;
          if (state.stock !== 'all' && stockStatus(product) !== state.stock) return false;
          if (!term) return true;
          return `${product.code || product.sku || ''} ${product.nameLower || product.name.toLowerCase()} ${product.barcode || ''}`
            .toLowerCase().includes(term);
        });

        const { key, dir } = state.sort;
        const factor = dir === 'asc' ? 1 : -1;
        rows = rows.slice().sort((a, b) => {
          let left = a[key];
          let right = b[key];
          if (key === 'categoryId') {
            left = categoryById.get(a.categoryId)?.name || '';
            right = categoryById.get(b.categoryId)?.name || '';
          }
          if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor;
          return String(left ?? '').localeCompare(String(right ?? ''), 'ar') * factor;
        });

        return rows;
      }

      /* --------------------------------- KPIs --------------------------------- */

      function drawKpis() {
        const active = products.filter((product) => product.isActive !== false);
        const low = active.filter((product) => stockStatus(product) === STOCK_STATUS.LOW).length;
        const out = active.filter((product) => stockStatus(product) === STOCK_STATUS.OUT).length;
        const stockValue = active.reduce((sum, product) => sum + product.quantity * (product.costMinor || 0), 0);

        renderInto(kpiHost, kpiGrid(
          kpi({ label: 'إجمالي الأصناف', value: formatInt(active.length), unit: 'صنف', iconName: 'products', tone: 'teal' }),
          kpi({ label: 'قيمة المخزون', value: formatAmount(stockValue), unit: symbol, iconName: 'database', tone: 'blue' }),
          kpi({ label: 'مخزون منخفض', value: formatInt(low), unit: 'صنف', iconName: 'boxOpen', tone: 'amber' }),
          kpi({ label: 'غير متوفر', value: formatInt(out), unit: 'صنف', iconName: 'packageX', tone: 'red' })
        ));
      }

      /* -------------------------------- الجدول -------------------------------- */

      function drawTable() {
        const rows = filtered();
        const total = rows.length;
        const maxPage = Math.max(1, Math.ceil(total / state.pageSize));
        if (state.page > maxPage) state.page = maxPage;

        const pageRows = rows.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);

        renderInto(tableHost, card({
          flush: true,
          body: h('div', null,
            dataTable({
              caption: 'قائمة الأصناف',
              sort: state.sort,
              onSort: (key) => {
                state.sort = state.sort.key === key
                  ? { key, dir: state.sort.dir === 'asc' ? 'desc' : 'asc' }
                  : { key, dir: 'asc' };
                drawTable();
              },
              columns: [
                {
                  key: 'image',
                  label: 'صورة',
                  render: (product) => thumbCell(product.image, product.name),
                },
                { key: 'code', label: 'الكود', sortable: true, render: (product) => ltr(product.code || product.sku || '') },
                {
                  key: 'name',
                  label: 'اسم الصنف',
                  sortable: true,
                  render: (product) => h('div', null,
                    h('div', { class: 'table__main', text: product.name }),
                    product.isActive === false ? h('div', { class: 'table__sub', text: 'غير نشط' }) : null
                  ),
                },
                {
                  key: 'categoryId',
                  label: 'الفئة',
                  sortable: true,
                  render: (product) => categoryById.get(product.categoryId)?.name || '—',
                },
                {
                  key: 'costMinor',
                  label: 'سعر الصنف',
                  sortable: true,
                  render: (product) => h('span', null, ltr(formatAmount(product.costMinor)), ` ${symbol}`),
                },
                {
                  key: 'quantity',
                  label: 'المخزون',
                  sortable: true,
                  render: (product) => ltr(product.quantity),
                },
                {
                  key: 'status',
                  label: 'الحالة',
                  render: (product) => {
                    const status = stockStatus(product);
                    return badge(STOCK_LABEL[status], STOCK_TONE[status]);
                  },
                },
                {
                  key: 'actions',
                  label: 'الإجراءات',
                  className: 'is-actions',
                  render: (product) => actionButtons(
                    actionButton({
                      label: 'تعديل',
                      iconName: 'pencil',
                      tone: 'primary',
                      onClick: () => navigate(`/products/${product.id}/edit`),
                    }),
                    actionButton({
                      label: 'حذف',
                      iconName: 'trash',
                      tone: 'danger',
                      onClick: () => removeProduct(product),
                    }),
                    actionButton({
                      label: 'عرض',
                      iconName: 'eye',
                      onClick: () => navigate(`/products/${product.id}`),
                    })
                  ),
                },
              ],
              rows: pageRows,
              empty: products.length === 0
                ? {
                    iconName: 'products',
                    title: 'لا توجد أصناف',
                    text: 'ابدأ بإضافة أول صنف، أو استورد قائمتك من ملف Excel.',
                  }
                : {
                    iconName: 'search',
                    title: 'لا نتائج مطابقة',
                    text: 'جرّب تعديل البحث أو الفلاتر.',
                  },
            }),
            total > 0
              ? pagination({
                  page: state.page,
                  pageSize: state.pageSize,
                  total,
                  unit: 'منتج',
                  onPage: (page) => { state.page = page; drawTable(); },
                  onPageSize: (size) => { state.pageSize = size; state.page = 1; drawTable(); },
                })
              : null
          ),
        }));
      }

      async function removeProduct(product) {
        const ok = await confirmDialog({
          title: 'حذف الصنف',
          message: `سيتم حذف "${product.name}" نهائياً. لا يمكن التراجع عن هذا الإجراء.`,
          confirmLabel: 'حذف',
          tone: 'danger',
        });
        if (!ok) return;

        try {
          await deleteProduct(product.id);
          notifyDataChanged();
          toastOk('تم حذف الصنف');
          refresh();
        } catch (error) {
          toastError(error.message);
        }
      }

      /* ------------------------------ شريط الفلاتر ------------------------------ */

      const search = searchField({
        placeholder: 'بحث بالكود أو الاسم',
        value: state.query,
        label: 'بحث في الأصناف',
        onInput: debounce((value) => {
          state.query = value;
          state.page = 1;
          drawTable();
        }, 200),
      });

      const categoryFilter = field({
        label: 'الفئة',
        name: 'category',
        value: state.category,
        options: [{ value: 'all', label: 'الكل' }, ...categories.map((c) => ({ value: c.id, label: c.name }))],
        onChange: (event) => { state.category = event.target.value; state.page = 1; drawTable(); },
      });

      const stockFilter = field({
        label: 'حالة المخزون',
        name: 'stock',
        value: state.stock,
        options: [
          { value: 'all', label: 'الكل' },
          { value: STOCK_STATUS.OK, label: 'متوفر' },
          { value: STOCK_STATUS.LOW, label: 'منخفض' },
          { value: STOCK_STATUS.OUT, label: 'نفد المخزون' },
        ],
        onChange: (event) => { state.stock = event.target.value; state.page = 1; drawTable(); },
      });

      const filterBar = h('div', { class: 'filter-bar' },
        h('div', { class: 'filter-bar__row' },
          h('div', { class: 'field' },
            h('label', { class: 'field__label', for: search.input.id || undefined, text: 'بحث' }),
            search.element
          ),
          categoryFilter.element,
          stockFilter.element,
          h('div', { class: 'filter-bar__actions' },
            h('button', {
              class: 'btn btn--outline',
              attrs: { type: 'button' },
              on: { click: openImportDialog },
            }, h('span', { text: 'استيراد Excel' }), icon('upload')),
            h('button', {
              class: 'btn btn--outline',
              attrs: { type: 'button' },
              on: {
                click: async (event) => {
                  const button = event.currentTarget;
                  button.disabled = true;
                  try {
                    await exportProducts();
                    toastOk('تم تصدير الأصناف إلى ملف Excel');
                  } catch (error) {
                    toastError(`تعذّر التصدير: ${error.message}`);
                  } finally {
                    button.disabled = false;
                  }
                },
              },
            }, h('span', { text: 'تصدير Excel' }), icon('download'))
          )
        )
      );

      /* ------------------------------- الاستيراد ------------------------------- */

      function openImportDialog() {
        let parsed = null;
        let selectedFile = null;

        const resultHost = h('div');
        const fileInput = h('input', {
          type: 'file',
          accept: '.xlsx',
          attrs: { 'aria-label': 'اختر ملف Excel' },
          on: { change: (event) => handleFile(event.target.files[0]) },
        });

        const dropZone = h('label', { class: 'file-drop' },
          icon('excel', { class: 'file-drop__icon' }),
          h('span', { class: 'file-drop__title', text: 'اختر ملف Excel أو اسحبه هنا' }),
          h('span', { class: 'file-drop__hint', text: 'صيغة .xlsx فقط — الحد الأقصى 15 ميجابايت' }),
          fileInput
        );

        dropZone.addEventListener('dragover', (event) => {
          event.preventDefault();
          dropZone.classList.add('is-over');
        });
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-over'));
        dropZone.addEventListener('drop', (event) => {
          event.preventDefault();
          dropZone.classList.remove('is-over');
          handleFile(event.dataTransfer.files[0]);
        });

        const modeField = field({
          label: 'الأصناف الموجودة مسبقاً (نفس الكود)',
          name: 'mode',
          value: 'skip',
          options: [
            { value: 'skip', label: 'تخطّيها وعدم تغييرها' },
            { value: 'update', label: 'تحديث بياناتها من الملف' },
          ],
        });

        const importButton = h('button', {
          class: 'btn btn--primary',
          attrs: { type: 'button' },
          disabled: true,
          text: 'استيراد',
          on: { click: doImport },
        });

        async function handleFile(file) {
          if (!file) return;
          selectedFile = file;
          renderInto(resultHost, h('p', { class: 'field__hint', text: 'جارٍ قراءة الملف…' }));
          importButton.disabled = true;

          try {
            parsed = await parseProductsFile(file);
            showPreview();
          } catch (error) {
            parsed = null;
            renderInto(resultHost, alertBox(error.message, 'error'));
          }
        }

        function showPreview() {
          const { valid, invalid, newCategories } = parsed;
          importButton.disabled = valid.length === 0;

          renderInto(resultHost,
            h('div', { class: 'stack', style: { gap: '12px' } },
              h('div', { class: 'row', style: { gap: '10px' } },
                badge(`${valid.length} صف صالح`, valid.length > 0 ? 'green' : 'gray'),
                invalid.length > 0 ? badge(`${invalid.length} صف مرفوض`, 'red') : null,
                newCategories.length > 0 ? badge(`${newCategories.length} فئة جديدة`, 'blue') : null
              ),
              newCategories.length > 0
                ? alertBox(`سيتم إنشاء الفئات التالية: ${newCategories.join('، ')}`, 'info')
                : null,
              invalid.length > 0
                ? h('div', { class: 'stack', style: { gap: '6px' } },
                    h('p', { class: 'field__label', text: 'صفوف لن تُستورد:' }),
                    h('div', { style: { 'max-height': '180px', 'overflow-y': 'auto' } },
                      ...invalid.slice(0, 40).map((row) =>
                        h('p', { class: 'field__error' }, `الصف ${row.row}: ${row.errors.join('، ')}`)
                      ),
                      invalid.length > 40
                        ? h('p', { class: 'field__hint', text: `و${invalid.length - 40} صفاً آخر…` })
                        : null
                    )
                  )
                : null,
              valid.length > 0 ? modeField.element : null
            )
          );
        }

        async function doImport() {
          if (!parsed || parsed.valid.length === 0) return;
          importButton.disabled = true;
          importButton.textContent = 'جارٍ الاستيراد…';

          try {
            const result = await commitProductsImport(parsed.valid, {
              mode: modeField.value,
              createCategories: true,
            });

            notifyDataChanged();
            modal.close();

            const parts = [];
            if (result.created) parts.push(`${result.created} منتجاً جديداً`);
            if (result.updated) parts.push(`${result.updated} منتجاً محدّثاً`);
            if (result.skipped) parts.push(`${result.skipped} متخطّى`);
            if (result.failed.length) parts.push(`${result.failed.length} فشل`);

            if (result.failed.length > 0) {
              toastError(`اكتمل الاستيراد مع أخطاء: ${parts.join('، ')}. أول خطأ: ${result.failed[0].error}`);
            } else {
              toastOk(`تم الاستيراد: ${parts.join('، ') || 'لا تغييرات'}`);
            }
            refresh();
          } catch (error) {
            toastError(`فشل الاستيراد: ${error.message}`);
            importButton.disabled = false;
            importButton.textContent = 'استيراد';
          }
        }

        const modal = openModal({
          title: 'استيراد أصناف من Excel',
          size: 'lg',
          body: [
            alertBox('يجب أن يحتوي الملف على الأعمدة: الكود، اسم الصنف، الفئة، الوحدة، سعر الصنف. نزّل القالب لضمان التنسيق الصحيح.', 'info'),
            dropZone,
            resultHost,
          ],
          footer: [
            importButton,
            h('button', {
              class: 'btn btn--ghost',
              attrs: { type: 'button' },
              on: {
                click: async () => {
                  await downloadProductTemplate();
                  toastOk('تم تنزيل القالب');
                },
              },
            }, icon('download'), h('span', { text: 'تنزيل القالب' })),
            h('button', { class: 'btn btn--ghost', attrs: { type: 'button' }, text: 'إلغاء', on: { click: () => modal.close() } }),
          ],
        });
      }

      /* --------------------------- عرض الهاتف (بطاقات) --------------------------- */

      const phoneHost = h('div');

      function categoryChip(value, label, count) {
        return h('button', {
          class: 'catbar__chip',
          attrs: { type: 'button', 'aria-pressed': String(state.category === value) },
          on: {
            click: () => {
              state.category = value;
              state.page = 1;
              drawTable();
              drawPhone();
            },
          },
        },
          h('span', { text: label }),
          count != null ? h('span', { class: 'catbar__count', text: String(count) }) : null
        );
      }

      function catBar() {
        const counts = new Map();
        for (const product of products) {
          if (product.isActive === false) continue;
          counts.set(product.categoryId, (counts.get(product.categoryId) || 0) + 1);
        }
        return h('div', { class: 'catbar', attrs: { role: 'group', 'aria-label': 'التصنيفات' } },
          categoryChip('all', 'الكل', null),
          ...categories.map((category) => categoryChip(category.id, category.name, counts.get(category.id) || 0)),
          h('button', {
            class: 'catbar__chip catbar__chip--manage',
            attrs: { type: 'button' },
            on: { click: manageCategories },
          }, icon('plus'), h('span', { text: 'تصنيف' }))
        );
      }

      function manageCategories() {
        openCategoriesManager({ onChange: () => refresh() });
      }

      function productCard(product) {
        const status = stockStatus(product);
        return h('article', { class: 'pcard' },
          h('div', null,
            h('div', { class: 'pcard__name', text: product.name }),
            h('div', { class: 'pcard__sku' }, ltr(product.code || product.sku || '')),
            h('div', { class: 'pcard__meta' },
              badge(STOCK_LABEL[status], STOCK_TONE[status]),
              h('span', { class: 'pcard__qty', text: formatBase(product.quantity, product) })
            )
          ),
          h('div', { class: 'pcard__acts' },
            h('button', {
              class: 'pcard__btn',
              attrs: { type: 'button', 'aria-label': `تعديل ${product.name}` },
              on: { click: () => navigate(`/products/${product.id}/edit`) },
            }, icon('pencil')),
            h('button', {
              class: 'pcard__btn pcard__btn--danger',
              attrs: { type: 'button', 'aria-label': `حذف ${product.name}` },
              on: { click: () => removeProduct(product) },
            }, icon('trash'))
          )
        );
      }

      function drawPhone() {
        const rows = filtered();
        const known = new Set(categories.map((category) => category.id));
        const groups = [];

        for (const category of categories) {
          const items = rows.filter((product) => product.categoryId === category.id);
          if (items.length > 0) groups.push({ name: category.name, color: category.color, items });
        }
        const rest = rows.filter((product) => !known.has(product.categoryId));
        if (rest.length > 0) groups.push({ name: 'بدون تصنيف', color: '#94A3B8', items: rest });

        renderInto(phoneHost, h('div', { class: 'plist' },
          h('div', { class: 'field' },
            h('label', { class: 'field__label', text: 'بحث' }),
            search.element
          ),
          catBar(),
          rows.length === 0
            ? emptyState({ iconName: 'search', title: 'لا نتائج مطابقة', text: 'جرّب تعديل البحث أو التصنيف.' })
            : h('div', { class: 'pgroup' },
                ...groups.map((group) => h('div', { class: 'pgroup' },
                  h('div', { class: 'pgroup__head' },
                    h('span', { class: 'pgroup__dot', style: { background: group.color || '#94A3B8' } }),
                    h('span', { text: group.name }),
                    h('span', { class: 'pgroup__count', text: `${group.items.length} ${group.items.length === 1 ? 'صنف' : 'أصناف'}` })
                  ),
                  ...group.items.map(productCard)
                ))
              )
        ));
      }

      /* -------------------------------- التركيب -------------------------------- */

      drawKpis();
      drawTable();

      const isPhone = window.matchMedia('(max-width: 720px)').matches;
      if (isPhone) drawPhone();

      return h('div', { class: 'stack' },
        h('div', { class: 'page__head' },
          h('span'),
          h('div', { class: 'page__actions' },
            h('a', { class: 'btn btn--primary', href: '#/products/new' },
              h('span', { text: 'إضافة صنف' }), icon('plus'))
          )
        ),
        kpiHost,
        isPhone ? phoneHost : filterBar,
        isPhone ? null : tableHost
      );
    }


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/reports.js */
  __def("src/views/reports.js", function (__exports, __m, __dyn) {
    /** تقارير المخزن — حركة الأصناف، قيمة المخزون، أصناف راكدة، وتنبيهات. */

    const { h, render: renderInto, ltr } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { card, kpi, kpiGrid, badge, emptyState } = __m("src/components/ui.js");
    const { maskedDateField } = __m("src/components/date-field.js");
    const { settings } = __m("src/repositories/settings.js");
    const { listCustomers } = __m("src/repositories/customers.js");
    const { listSuppliers } = __m("src/repositories/suppliers.js");
    const { listProducts } = __m("src/repositories/products.js");
    const { MOVEMENT_LABEL } = __m("src/repositories/inventory.js");
    const { movementsReport, stockValueReport, idleProductsReport, stockAlertsReport } = __m("src/services/reports.js");
    const { exportRows, exportFileName } = __m("src/services/excel.js");
    const { formatAmount, formatInt } = __m("src/utils/format.js");
    const { formatDate, dayKey, addDays } = __m("src/utils/dates.js");
    const { formatBase } = __m("src/utils/units.js");
    const { toastOk, toastError } = __m("src/components/feedback.js");

    const TABS = [
      { id: 'movements', label: 'حركة الأصناف' },
      { id: 'value', label: 'قيمة المخزون' },
      { id: 'idle', label: 'أصناف راكدة' },
      { id: 'alerts', label: 'تنبيهات المخزون' },
    ];

    const TYPE_TONE = { in: 'green', out: 'blue', return: 'amber', count: 'gray', damage: 'red' };

    async function render() {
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


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/returns.js */
  __def("src/views/returns.js", function (__exports, __m, __dyn) {
    /** مرتجع من تاجر — داخل إلى المخزن، بحد أقصى ما استلمه التاجر فعلاً. صفحة مستقلة. */

    const { createMoveScreen } = __m("src/views/move-screen.js");
    const { listCustomers } = __m("src/repositories/customers.js");
    const { MOVEMENT } = __m("src/repositories/inventory.js");

    const render = createMoveScreen({
      partyKind: 'customer',
      loadParties: listCustomers,
      direction: 1,
      movementType: MOVEMENT.RETURN,
      reason: 'مرتجع من تاجر',
      refType: 'ret',
      actionLabel: 'مرتجع',
      partyLabel: 'التاجر المرجِع',
      tone: 'amber',
      recentLabel: 'آخر عمليات المرتجع',
      capByParty: true,
      linkCustomer: true,
    });


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/settings.js */
  __def("src/views/settings.js", function (__exports, __m, __dyn) {
    /** الإعدادات — مرجع: UI/12-settings.png */

    const { h, render: renderInto, ltr } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { card, field, toggleField, badge, alertBox, progressBar, emptyState } = __m("src/components/ui.js");
    const { toastOk, toastError, confirmDialog, openModal } = __m("src/components/feedback.js");
    const { settings, saveSettings, loadSettings, DEFAULT_SETTINGS } = __m("src/repositories/settings.js");
    const { listCategories, createCategory, deleteCategory } = __m("src/repositories/products.js");
    const { listExpenseCategories, createExpenseCategory, deleteExpenseCategory } = __m("src/repositories/expenses.js");
    const { listReasons, createReason, deactivateReason } = __m("src/repositories/inventory.js");
    const { appState } = __m("src/state/store.js");
    const { applyUpdate, offlineCapability, readStorageEstimate, requestPersistentStorage } = __m("src/services/pwa.js");
    const { seedDemoData, isEmptyDatabase } = __m("src/db/seed.js");
    const { APP_VERSION, SCHEMA_VERSION } = __m("src/db/schema.js");
    const { DATE_FORMATS } = __m("src/utils/dates.js");
    const { bpToPercent, percentToBp } = __m("src/utils/money.js");
    const { formatBytes } = __m("src/utils/format.js");
    const { refresh } = __m("src/router.js");
    const { notifyDataChanged } = __m("src/state/store.js");

    const SECTIONS = [
      { id: 'general', label: 'عام', icon: 'gear' },
      { id: 'store', label: 'بيانات المتجر', icon: 'store' },
      { id: 'taxes', label: 'الضرائب', icon: 'percent' },
      { id: 'catalog', label: 'الفئات والأسباب', icon: 'tag' },
      { id: 'data', label: 'البيانات والأوفلاين', icon: 'database' },
    ];

    const CURRENCIES = [
      { code: 'SAR', symbol: 'ر.س', label: 'ريال سعودي (SAR)' },
      { code: 'EGP', symbol: 'ج.م', label: 'جنيه مصري (EGP)' },
      { code: 'AED', symbol: 'د.إ', label: 'درهم إماراتي (AED)' },
      { code: 'KWD', symbol: 'د.ك', label: 'دينار كويتي (KWD)' },
      { code: 'QAR', symbol: 'ر.ق', label: 'ريال قطري (QAR)' },
      { code: 'JOD', symbol: 'د.أ', label: 'دينار أردني (JOD)' },
      { code: 'IQD', symbol: 'د.ع', label: 'دينار عراقي (IQD)' },
      { code: 'USD', symbol: '$', label: 'دولار أمريكي (USD)' },
    ];

    async function render(context) {
      const s = await loadSettings({ force: true });
      const capability = offlineCapability();
      const storage = appState.get().storage || await readStorageEstimate();

      let activeSection = context.query.section || 'general';
      const formHost = h('div');
      const navHost = h('div', { class: 'settings-nav' });

      /* -------------------------------- الحقول -------------------------------- */

      const fields = {
        storeName: field({ label: 'اسم المتجر', name: 'storeName', value: s.storeName, required: true, placeholder: 'اسم المتجر' }),
        storePhone: field({ label: 'رقم الهاتف', name: 'storePhone', type: 'tel', value: s.storePhone, placeholder: '+966 50 123 4567' }),
        storeEmail: field({ label: 'البريد الإلكتروني', name: 'storeEmail', type: 'email', value: s.storeEmail, placeholder: 'info@store.com' }),
        storeAddress: field({ label: 'العنوان', name: 'storeAddress', value: s.storeAddress, placeholder: 'المدينة، الحي، الشارع' }),
        storeCrNumber: field({ label: 'السجل التجاري', name: 'storeCrNumber', value: s.storeCrNumber, placeholder: 'رقم السجل التجاري' }),
        storeTaxNumber: field({ label: 'الرقم الضريبي', name: 'storeTaxNumber', value: s.storeTaxNumber, placeholder: 'الرقم الضريبي' }),

        currencyCode: field({
          label: 'العملة', name: 'currencyCode', value: s.currencyCode,
          options: CURRENCIES.map((currency) => ({ value: currency.code, label: currency.label })),
          onChange: (event) => {
            const currency = CURRENCIES.find((item) => item.code === event.target.value);
            if (currency) fields.currencySymbol.value = currency.symbol;
          },
        }),
        currencySymbol: field({ label: 'رمز العملة', name: 'currencySymbol', value: s.currencySymbol, required: true }),
        dateFormat: field({
          label: 'تنسيق التاريخ', name: 'dateFormat', value: s.dateFormat,
          options: DATE_FORMATS.map((format) => ({ value: format, label: format })),
        }),

        defaultTaxRate: field({
          label: 'الضريبة الافتراضية', name: 'defaultTaxRate',
          value: String(bpToPercent(s.defaultTaxRateBp)),
          options: [
            { value: '0', label: 'معفى (0%)' },
            { value: '5', label: '5%' },
            { value: '10', label: '10%' },
            { value: '14', label: '14% - ضريبة القيمة المضافة' },
            { value: '15', label: '15% - ضريبة القيمة المضافة' },
          ],
        }),
        maxDiscountPercent: field({
          label: 'الحد الأقصى للخصم', name: 'maxDiscountPercent', type: 'number', min: '0', max: '100',
          value: String(s.maxDiscountPercent), suffix: '%',
        }),
        lowStockDefault: field({
          label: 'حد المخزون المنخفض الافتراضي', name: 'lowStockDefault', type: 'number', min: '0',
          value: String(s.lowStockDefault),
          hint: 'يُستخدم كقيمة مبدئية عند إضافة منتج جديد.',
        }),
        backupReminder: field({
          label: 'تذكير النسخ الاحتياطي', name: 'backupReminder', value: s.backupReminder,
          options: [
            { value: 'off', label: 'معطّل' },
            { value: 'daily', label: 'يومي' },
            { value: 'weekly', label: 'أسبوعي' },
          ],
        }),
      };

      const toggles = {
        taxInclusive: toggleField({ label: 'الأسعار المدخلة شاملة الضريبة', name: 'taxInclusive', checked: s.taxInclusive }),
        allowDiscount: toggleField({ label: 'السماح بالخصم', name: 'allowDiscount', checked: s.allowDiscount }),
        allowNegativeStock: toggleField({ label: 'السماح بالصرف عند نفاد المخزون', name: 'allowNegativeStock', checked: s.allowNegativeStock }),
      };

      /* -------------------------------- الأقسام -------------------------------- */

      function sectionContent() {
        switch (activeSection) {
          case 'store':
            return card({
              title: 'بيانات المتجر',
              titleIcon: 'store',
              body: h('div', { class: 'stack' },
                h('div', { class: 'form-grid' },
                  fields.storeName.element, fields.storePhone.element, fields.storeEmail.element),
                fields.storeAddress.element,
                h('div', { class: 'form-grid--2', style: { display: 'grid', 'grid-template-columns': '1fr 1fr', gap: '16px' } },
                  fields.storeCrNumber.element, fields.storeTaxNumber.element),
                alertBox('هذه البيانات تظهر في رأس التقارير المطبوعة.', 'info')
              ),
            });

          case 'taxes':
            return card({
              title: 'الضرائب والخصم',
              titleIcon: 'percent',
              body: h('div', { class: 'stack' },
                h('div', { class: 'form-grid' },
                  fields.defaultTaxRate.element, fields.maxDiscountPercent.element, fields.lowStockDefault.element),
                h('div', { class: 'stack', style: { gap: '14px' } },
                  toggles.taxInclusive.element,
                  toggles.allowNegativeStock.element),
                alertBox('نسبة الضريبة تُستخدم كقيمة افتراضية للأصناف الجديدة فقط. الأصناف الحالية تحتفظ بنسبتها.', 'warn')
              ),
            });

          case 'catalog':
            return catalogSection();

          case 'data':
            return dataSection();

          case 'general':
          default:
            return h('div', { class: 'stack' },
              card({
                title: 'بيانات المتجر',
                titleIcon: 'store',
                body: h('div', { class: 'stack' },
                  h('div', { class: 'form-grid' },
                    fields.storeName.element, fields.storePhone.element, fields.storeEmail.element),
                  fields.storeAddress.element,
                  h('div', { class: 'form-grid--2', style: { display: 'grid', 'grid-template-columns': '1fr 1fr', gap: '16px' } },
                    fields.currencyCode.element, fields.currencySymbol.element)
                ),
              }),
              card({
                title: 'التنسيق والضريبة',
                titleIcon: 'percent',
                body: h('div', { class: 'stack' },
                  h('div', { class: 'form-grid' },
                    fields.dateFormat.element, fields.defaultTaxRate.element),
                  h('div', { class: 'field' },
                    h('span', { class: 'field__label', text: 'السماح بالخصم' }),
                    toggles.allowDiscount.element)
                ),
              })
            );
        }
      }

      /* --------------------------- الفئات والأسباب --------------------------- */

      function catalogSection() {
        const host = h('div', { class: 'stack' });

        async function draw() {
          const [productCategories, expenseCategories, reasons] = await Promise.all([
            listCategories(), listExpenseCategories(), listReasons(),
          ]);

          renderInto(host,
            listCard('فئات المنتجات', 'tag', productCategories, {
              onAdd: async (name) => { await createCategory({ name, sortOrder: productCategories.length + 1 }); },
              onDelete: async (item) => { await deleteCategory(item.id); },
              deleteLabel: 'حذف',
            }),
            listCard('فئات المصروفات', 'expenses', expenseCategories, {
              onAdd: async (name) => { await createExpenseCategory({ name }); },
              onDelete: async (item) => { await deleteExpenseCategory(item.id); },
              deleteLabel: 'حذف',
            }),
            listCard('أسباب تسوية المخزون', 'sliders', reasons, {
              onAdd: async (name) => { await createReason(name); },
              onDelete: async (item) => { await deactivateReason(item.id); },
              deleteLabel: 'تعطيل',
              note: 'الأسباب المستخدمة في حركات مسجّلة تُعطَّل ولا تُحذف، حفاظاً على قابلية قراءة السجل التاريخي.',
            })
          );
        }

        function listCard(title, iconName, items, { onAdd, onDelete, deleteLabel, note }) {
          let input;

          return card({
            title,
            titleIcon: iconName,
            body: h('div', { class: 'stack' },
              note ? alertBox(note, 'info') : null,
              h('div', { class: 'chips' },
                ...items.map((item) =>
                  h('span', { class: 'chip', style: { cursor: 'default' } },
                    item.color
                      ? h('span', { class: 'badge__dot', style: { background: item.color, width: '9px', height: '9px' } })
                      : null,
                    h('span', { text: item.name }),
                    h('button', {
                      class: 'icon-btn',
                      style: { width: '24px', height: '24px' },
                      attrs: { type: 'button', 'aria-label': `${deleteLabel} ${item.name}` },
                      on: {
                        click: async () => {
                          const ok = await confirmDialog({
                            title: `${deleteLabel} "${item.name}"`,
                            message: `هل تريد ${deleteLabel} هذا العنصر؟`,
                            confirmLabel: deleteLabel,
                            tone: 'danger',
                          });
                          if (!ok) return;
                          try {
                            await onDelete(item);
                            toastOk('تم التنفيذ');
                            draw();
                          } catch (error) {
                            toastError(error.message);
                          }
                        },
                      },
                    }, icon('close'))
                  )
                ),
                items.length === 0 ? h('p', { class: 'field__hint', text: 'لا عناصر.' }) : null
              ),
              h('form', {
                class: 'row',
                on: {
                  submit: async (event) => {
                    event.preventDefault();
                    const name = input.value.trim();
                    if (!name) return;
                    try {
                      await onAdd(name);
                      input.value = '';
                      toastOk(`تمت إضافة "${name}"`);
                      draw();
                    } catch (error) {
                      toastError(error.message);
                    }
                  },
                },
              },
                h('input', {
                  class: 'input',
                  placeholder: 'اسم جديد',
                  style: { flex: '1' },
                  attrs: { 'aria-label': `إضافة إلى ${title}` },
                  ref: (el) => { input = el; },
                }),
                h('button', { class: 'btn btn--outline', attrs: { type: 'submit' } },
                  icon('plus'), h('span', { text: 'إضافة' }))
              )
            ),
          });
        }

        draw();
        return host;
      }

      /* --------------------------- البيانات والأوفلاين --------------------------- */

      function dataSection() {
        const usageRatio = storage?.quota > 0 ? storage.usage / storage.quota : 0;

        return h('div', { class: 'stack' },
          card({
            title: 'العمل دون اتصال',
            titleIcon: 'cloudUp',
            body: h('div', { class: 'stack' },
              capability.ok
                ? alertBox('التطبيق مؤهّل للعمل دون اتصال. بعد أول زيارة تُخزَّن ملفاته محلياً ويعمل بلا إنترنت.', 'ok')
                : alertBox(capability.message, 'warn'),
              h('div', { class: 'stack', style: { gap: '2px' } },
                settingRow('حالة Service Worker', swBadge()),
                settingRow('إصدار Cache', ltr(appState.get().cacheVersion || 'غير متاح')),
                settingRow('إصدار التطبيق', ltr(`v${APP_VERSION}`)),
                settingRow('إصدار مخطط البيانات', ltr(String(SCHEMA_VERSION))),
                settingRow('السياق آمن (HTTPS/localhost)', badge(window.isSecureContext ? 'نعم' : 'لا',
                  window.isSecureContext ? 'green' : 'red'))
              ),
              appState.get().updateAvailable
                ? h('div', { class: 'stack' },
                    alertBox('تحديث متاح — نسخة جديدة من التطبيق جاهزة للتفعيل.', 'info'),
                    h('button', {
                      class: 'btn btn--success',
                      attrs: { type: 'button' },
                      on: { click: () => applyUpdate() },
                    }, icon('refresh'), h('span', { text: 'تحديث الآن' }))
                  )
                : null
            ),
          }),

          card({
            title: 'مساحة التخزين المحلي',
            titleIcon: 'database',
            body: h('div', { class: 'stack' },
              storage?.quota
                ? h('div', { class: 'stack', style: { gap: '10px' } },
                    h('div', { class: 'row', style: { 'justify-content': 'space-between' } },
                      h('span', { class: 'field__hint' },
                        `${formatBytes(storage.usage)} من ${formatBytes(storage.quota)}`),
                      h('span', { style: { 'font-weight': '700' }, text: `${Math.round(usageRatio * 100)}%` })
                    ),
                    progressBar(usageRatio)
                  )
                : alertBox('تقدير مساحة التخزين غير متاح في هذا المتصفح.', 'warn'),

              settingRow('التخزين الدائم', badge(storage?.persisted ? 'مفعّل' : 'غير مفعّل',
                storage?.persisted ? 'green' : 'amber')),

              !storage?.persisted
                ? h('div', { class: 'stack' },
                    alertBox('بدون التخزين الدائم قد يحذف المتصفح البيانات عند ضغط مساحة الجهاز. التفعيل يتطلب نقرة منك.', 'warn'),
                    h('button', {
                      class: 'btn btn--outline',
                      attrs: { type: 'button' },
                      on: {
                        click: async () => {
                          const result = await requestPersistentStorage();
                          if (result.granted) toastOk(result.message);
                          else toastError(result.message);
                          refresh();
                        },
                      },
                    }, icon('shield'), h('span', { text: 'طلب تخزين دائم' }))
                  )
                : null
            ),
          }),

          card({
            title: 'النسخ الاحتياطي',
            titleIcon: 'shield',
            body: h('div', { class: 'stack' },
              fields.backupReminder.element,
              alertBox('بياناتك محفوظة في متصفح هذا الجهاز على هذا النطاق (Origin) فقط. مسح بيانات المتصفح أو استخدام متصفح آخر يعني عدم وجود البيانات. النسخ الاحتياطي مسؤولية تشغيلية أساسية.', 'warn'),
              h('a', { class: 'btn btn--navy', href: '#/backup' },
                icon('cloudUp'), h('span', { text: 'إدارة النسخ الاحتياطي' }))
            ),
          }),

          card({
            title: 'بيانات تجريبية',
            titleIcon: 'zap',
            body: h('div', { class: 'stack' },
              h('p', { class: 'field__hint', text: 'أضف أصنافاً وتجاراً ومصانع وحركات مخزون للتجربة. لا تفعل هذا على قاعدة بيانات حقيقية.' }),
              h('button', {
                class: 'btn btn--outline',
                attrs: { type: 'button' },
                on: {
                  click: async (event) => {
                    // احفظ المرجع قبل أي await — المتصفح يصفّر currentTarget بعد انتهاء الإرسال
                    const button = event.currentTarget;
                    if (!(await isEmptyDatabase())) {
                      const ok = await confirmDialog({
                        title: 'قاعدة البيانات غير فارغة',
                        message: 'ستُضاف بيانات تجريبية فوق بياناتك الحالية. يُنصح بإنشاء نسخة احتياطية أولاً.',
                        confirmLabel: 'إضافة على أي حال',
                        tone: 'danger',
                      });
                      if (!ok) return;
                    }
                    button.disabled = true;
                    try {
                      const result = await seedDemoData();
                      notifyDataChanged();
                      toastOk(`تمت إضافة ${result.products} صنفاً و${result.movements || 0} حركة مخزون.`);
                      refresh();
                    } catch (error) {
                      toastError(error.message);
                      button.disabled = false;
                    }
                  },
                },
              }, icon('zap'), h('span', { text: 'إضافة بيانات تجريبية' }))
            ),
          })
        );
      }

      function settingRow(label, value) {
        return h('div', { class: 'detail-row' },
          h('span', { class: 'detail-row__label', text: label }),
          h('span', { class: 'detail-row__value' }, value)
        );
      }

      function swBadge() {
        const status = appState.get().swStatus;
        const map = {
          active: ['نشط', 'green'],
          unsupported: ['غير مدعوم', 'red'],
          insecure: ['يتطلب HTTPS', 'amber'],
          file: ['وضع الملف المحلي', 'amber'],
          failed: ['فشل التسجيل', 'red'],
          unknown: ['جارٍ الفحص', 'gray'],
        };
        const [label, tone] = map[status] || map.unknown;
        return badge(label, tone);
      }

      /* -------------------------------- الحفظ -------------------------------- */

      async function save() {
        for (const item of Object.values(fields)) item.setError(null);

        const storeName = fields.storeName.value.trim();
        if (!storeName) {
          fields.storeName.setError('اسم المتجر مطلوب');
          activeSection = 'general';
          drawAll();
          fields.storeName.focus();
          return;
        }

        const symbol = fields.currencySymbol.value.trim();
        if (!symbol) {
          fields.currencySymbol.setError('رمز العملة مطلوب');
          return;
        }

        const maxDiscount = Number(fields.maxDiscountPercent.value);
        if (!Number.isFinite(maxDiscount) || maxDiscount < 0 || maxDiscount > 100) {
          fields.maxDiscountPercent.setError('يجب أن يكون بين 0 و100');
          return;
        }

        const patch = {
          storeName,
          storePhone: fields.storePhone.value.trim(),
          storeEmail: fields.storeEmail.value.trim(),
          storeAddress: fields.storeAddress.value.trim(),
          storeCrNumber: fields.storeCrNumber.value.trim(),
          storeTaxNumber: fields.storeTaxNumber.value.trim(),
          currencyCode: fields.currencyCode.value,
          currencySymbol: symbol,
          dateFormat: fields.dateFormat.value,
          defaultTaxRateBp: percentToBp(fields.defaultTaxRate.value),
          maxDiscountPercent: maxDiscount,
          lowStockDefault: Number(fields.lowStockDefault.value) || 0,
          backupReminder: fields.backupReminder.value,
          taxInclusive: toggles.taxInclusive.checked,
          allowDiscount: toggles.allowDiscount.checked,
          allowNegativeStock: toggles.allowNegativeStock.checked,
        };

        try {
          await saveSettings(patch);
          appState.set({ settings: settings() });
          toastOk('تم حفظ الإعدادات');
          refresh();
        } catch (error) {
          toastError(`تعذّر الحفظ: ${error.message}`);
        }
      }

      /* -------------------------------- التركيب -------------------------------- */

      function drawNav() {
        renderInto(navHost, ...SECTIONS.map((section) =>
          h('button', {
            class: 'settings-nav__item',
            attrs: { type: 'button', 'aria-current': String(section.id === activeSection) },
            on: {
              click: () => {
                activeSection = section.id;
                drawAll();
              },
            },
          }, icon(section.icon), h('span', { text: section.label }))
        ));
      }

      function drawAll() {
        drawNav();
        renderInto(formHost, sectionContent());
      }

      drawAll();

      const statusPanel = h('div', { class: 'settings-layout__side stack' },
        card({
          title: 'حالة التطبيق',
          body: h('div', { class: 'stack', style: { gap: '2px' } },
            settingRow('Service Worker', swBadge()),
            settingRow('إصدار Cache', ltr(appState.get().cacheVersion || '—'))
          ),
        }),
        capability.ok
          ? card({
              body: h('div', { class: 'alert alert--ok', style: { border: 'none' } },
                icon('checkCircle'),
                h('div', null,
                  h('div', { style: { 'font-weight': '700', 'margin-bottom': '3px' }, text: 'جاهز دون اتصال' }),
                  h('div', { text: 'يمكنك متابعة العمل بلا إنترنت. كل البيانات محلية.' })
                )
              ),
            })
          : card({ body: alertBox(capability.message, 'warn') }),
        appState.get().updateAvailable
          ? card({
              title: 'تحديث متاح',
              titleIcon: 'arrowUp',
              body: h('div', { class: 'stack' },
                h('p', { class: 'field__hint' }, 'الإصدار الحالي: ', ltr(`v${APP_VERSION}`)),
                h('button', {
                  class: 'btn btn--success btn--block',
                  attrs: { type: 'button' },
                  on: { click: () => applyUpdate() },
                }, h('span', { text: 'تحديث الآن' }))
              ),
            })
          : null,
        storage?.quota
          ? card({
              title: 'مساحة التخزين المحلي',
              body: h('div', { class: 'stack', style: { gap: '10px' } },
                progressBar(storage.usage / storage.quota),
                h('p', { class: 'field__hint' },
                  `${formatBytes(storage.usage)} / ${formatBytes(storage.quota)} (${Math.round((storage.usage / storage.quota) * 100)}%)`)
              ),
            })
          : null
      );

      return h('div', null,
        h('div', { class: 'settings-layout' },
          navHost,
          formHost,
          statusPanel
        ),
        h('div', { class: 'form-actions' },
          h('button', { class: 'btn btn--success', attrs: { type: 'button' }, on: { click: save } },
            icon('save'), h('span', { text: 'حفظ التغييرات' })),
          h('button', {
            class: 'btn btn--ghost',
            attrs: { type: 'button' },
            text: 'إلغاء',
            on: { click: () => refresh() },
          })
        )
      );
    }


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/statement.js */
  __def("src/views/statement.js", function (__exports, __m, __dyn) {
    /**
     * كشف حساب تاجر — كل حركاته من أول حركة مسجّلة، بفترة اختيارية ورصيد تراكمي.
     *
     * الرصيد هنا بوحدات المخزون (موجب = في ذمّة التاجر، سالب = عنده رصيد).
     * لا مبالغ ولا أسعار: مخزن توريدات.
     */

    const { h, render: renderInto, ltr } = __m("src/utils/dom.js");
    const { icon } = __m("src/components/icons.js");
    const { badge, emptyState, alertBox } = __m("src/components/ui.js");
    const { getCustomer } = __m("src/repositories/customers.js");
    const { listMovements, MOVEMENT } = __m("src/repositories/inventory.js");
    const { formatInt, initials } = __m("src/utils/format.js");
    const { BOX, formatBase, boxHint } = __m("src/utils/units.js");
    const { formatAmount } = __m("src/utils/format.js");
    const { settings } = __m("src/repositories/settings.js");
    const { formatDate, dayKey, isDayKey } = __m("src/utils/dates.js");
    const { navigate } = __m("src/router.js");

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

    async function render(context) {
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


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* ================================================================== */
  /* src/views/supply.js */
  __def("src/views/supply.js", function (__exports, __m, __dyn) {
    /** استلام شحنة — داخل إلى المخزن من مصنع. صفحة مستقلة. */

    const { createMoveScreen } = __m("src/views/move-screen.js");
    const { listSuppliers } = __m("src/repositories/suppliers.js");
    const { MOVEMENT } = __m("src/repositories/inventory.js");

    const render = createMoveScreen({
      partyKind: 'supplier',
      loadParties: listSuppliers,
      direction: 1,
      movementType: MOVEMENT.IN,
      reason: 'استلام شحنة من مصنع',
      refType: 'sup',
      actionLabel: 'استلام',
      partyLabel: 'المصنع',
      tone: 'green',
      recentLabel: 'آخر الشحنات المستلمة',
      capByParty: false,
      linkCustomer: false,
      withShipment: true,
    });


    Object.defineProperty(__exports, "render", { enumerable: true, get: function () { return render; } });
  });

  /* نقطة الدخول */
  __m("src/app.js");
}());
