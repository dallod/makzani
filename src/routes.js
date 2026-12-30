/** تسجيل مسارات التطبيق. الشاشات تُحمَّل ديناميكياً لتقصير أول رسم. */

import { route, setNotFound } from './router.js';
import { h } from './utils/dom.js';
import { emptyState } from './components/ui.js';
import { icon } from './components/icons.js';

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

export function registerRoutes() {
  route('/dashboard', screen(() => import('./views/home.js')), { title: 'المخزن' });
  
  route('/issue', screen(() => import('./views/issue.js')), { title: 'صرف لتاجر' });
  route('/supply', screen(() => import('./views/supply.js')), { title: 'استلام شحنة' });
  route('/returns', screen(() => import('./views/returns.js')), { title: 'مرتجع من تاجر' });

  route('/products', screen(() => import('./views/products.js')), { title: 'الأصناف' });
  route('/products/new', screen(() => import('./views/product-form.js')), { title: 'إضافة صنف جديد' });
  route('/products/:id/edit', screen(() => import('./views/product-form.js')), { title: 'تعديل الصنف' });
  route('/products/:id', screen(() => import('./views/product-form.js'), 'renderView'), { title: 'تفاصيل المنتج' });

  route('/inventory', screen(() => import('./views/inventory.js')), { title: 'المخزون' });

  

  route('/parties', screen(() => import('./views/parties.js')), { title: 'التجار' });
  route('/statement/:id', screen(() => import('./views/statement.js')), { title: 'كشف حساب تاجر' });


  route('/expenses', screen(() => import('./views/expenses.js')), { title: 'المصروفات' });
  route('/reports', screen(() => import('./views/reports.js')), { title: 'التقارير' });
  route('/backup', screen(() => import('./views/backup.js')), { title: 'النسخ الاحتياطي' });
  route('/settings', screen(() => import('./views/settings.js')), { title: 'الإعدادات' });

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
