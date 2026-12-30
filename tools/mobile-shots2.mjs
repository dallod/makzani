import { launch, serveStatic, sleep } from './browser.mjs';

const PORT = 8811;
const OUT = '/downloads/skoon-m2';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
const log = (...a) => console.log(...a);

try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/parties`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });

  await browser.evaluate(`(async () => {
    const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js');
    if (await isEmptyDatabase()) await seedDemoData();
  })()`);

  // سجل تجريبي: أربع عمليات صرف مؤرَّخة لعميل واحد
  const demo = await browser.evaluate(`(async () => {
    const { listProducts } = await import('/src/repositories/products.js');
    const { listCustomers } = await import('/src/repositories/customers.js');
    const { applyMovement, MOVEMENT } = await import('/src/repositories/inventory.js');
    const { tx, put } = await import('/src/db/db.js');
    const { STORES } = await import('/src/db/schema.js');

    const products = (await listProducts()).filter((p) => p.isActive !== false && p.quantity > 6);
    const customers = await listCustomers();
    const cust = customers[0];
    if (!cust) return { error: 'no customer' };

    const plan = [[26, [0, 1, 2]], [13, [3, 4]], [6, [0, 5, 6]], [1, [1, 2]]];
    for (const [daysAgo, idxs] of plan) {
      const refId = 'iss_demo_' + daysAgo;
      const created = await tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
        const out = [];
        for (const i of idxs) {
          const p = products[i % products.length];
          const r = await applyMovement(stores, {
            productId: p.id, delta: -1, type: MOVEMENT.OUT, reason: 'صرف لعميل',
            note: 'صرف إلى ' + cust.name, refType: 'issue', refId,
            customerId: cust.id, customerName: cust.name,
          });
          out.push(r.movement);
        }
        return out;
      });
      const d = new Date(Date.now() - daysAgo * 86400000);
      const iso = d.toISOString();
      const dk = iso.slice(0, 10);
      await tx(STORES.inventoryMovements, 'readwrite', async (stores) => {
        for (const m of created) await put(stores[STORES.inventoryMovements], { ...m, createdAt: iso, dayKey: dk });
      });
    }
    return { name: cust.name, id: cust.id, products: products.length };
  })()`);
  log('demo:', JSON.stringify(demo));

  const go = async (hash, wait = 1200) => {
    await browser.evaluate("window.location.hash = '#/__x'");
    await sleep(150);
    await browser.evaluate(`window.location.hash = '${hash}'`);
    await sleep(wait);
  };

  // 1) كشف حساب العميل
  await go(`#/statement/${demo.id}`, 1400);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/1-statement.png`);
  log('✓ 1-statement');

  // 2) قائمة العملاء
  await go('#/parties');
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/2-parties.png`);
  log('✓ 2-parties');

  // 3) الصرف
  await go('#/issue');
  await browser.evaluate("document.querySelector('.issue__cust')?.click()");
  await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()");
  await sleep(500);
  await browser.evaluate(`(() => {
    const cards = [...document.querySelectorAll('.product-card')];
    [0,1,3].forEach((i) => cards[i]?.click());
    cards[0]?.click();
  })()`);
  await sleep(600);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/3-issue.png`);
  log('✓ 3-issue');

  // 4) الأصناف
  await go('#/products');
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/4-products.png`);
  log('✓ 4-products');

  // 5) إدارة التصنيفات
  await browser.evaluate(`[...document.querySelectorAll('.catbar__chip')].find(b => b.textContent.includes('تصنيف'))?.click()`);
  await sleep(900);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/5-categories.png`);
  log('✓ 5-categories');

  log('layout:', await browser.evaluate("JSON.stringify({inner:innerWidth, scroll:document.documentElement.scrollWidth})"));
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter((m) => m.type === 'error').map((m) => m.text)];
  log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 5).join(' | ') : 'no console errors');
} finally {
  await browser.close();
  server.close();
}
