import { launch, serveStatic, sleep } from './browser.mjs';

const PORT = 8851;
const OUT = '/downloads/skoon-m4';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
const log = (...a) => console.log(...a);

try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/products`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });

  await browser.evaluate(`(async () => {
    const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js');
    if (await isEmptyDatabase()) await seedDemoData();
  })()`);

  const go = async (hash, wait = 1300) => {
    await browser.evaluate("window.location.hash = '#/__x'");
    await sleep(150);
    await browser.evaluate(`window.location.hash = '${hash}'`);
    await sleep(wait);
  };

  // 1) شاشة الصنف بخانة الصندوق
  const target = await browser.evaluate(`(async () => {
    const { listProducts } = await import('/src/repositories/products.js');
    const rows = await listProducts();
    const withBox = rows.find((p) => p.unitsPerBox && p.sku === 'SKU-1005') || rows.find((p) => p.unitsPerBox);
    return JSON.stringify({ id: withBox.id, name: withBox.name, box: withBox.unitsPerBox, qty: withBox.quantity });
  })()`);
  log('target:', target);
  const id = JSON.parse(target).id;

  await go(`#/products/${id}/edit`, 1400);
  await browser.evaluate(`(() => {
    const input = [...document.querySelectorAll('input')].find((i) => i.getAttribute('aria-label') === 'عدد القطع في الصندوق' || i.name === 'unitsPerBox');
    const host = input ? input.closest('.field') : null;
    if (host) host.scrollIntoView({ block: 'center' });
    else window.scrollTo(0, 520);
  })()`);
  await sleep(400);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/1-product-form.png`);
  log('✓ 1-product-form');

  // 2) الصرف بوحدة الصندوق
  await go('#/issue');
  await browser.evaluate("document.querySelector('.issue__cust')?.click()");
  await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()");
  await sleep(500);

  // اختر وحدة صندوق
  await browser.evaluate(`(() => {
    const chip = [...document.querySelectorAll('.catbar__chip')].find((b) => b.textContent.trim() === 'صندوق');
    chip?.click();
  })()`);
  await sleep(400);

  // ابحث عن صنف له صندوق وأضف صندوقين
  await browser.evaluate(`(() => {
    const input = document.querySelector('.main input[type="search"]');
    input.value = 'شاي';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(700);
  await browser.evaluate(`(() => { const c = document.querySelectorAll('.product-card'); c[0]?.click(); c[0]?.click(); })()`);
  await sleep(700);
  await browser.evaluate(`(() => {
    const title = [...document.querySelectorAll('.section-title')].find((el) => el.textContent.includes('الأصناف في هذه العملية'));
    if (title) title.scrollIntoView({ block: 'start' });
  })()`);
  await sleep(500);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/2-issue-box.png`);
  log('✓ 2-issue-box');

  // 3) كارت الصنف في القائمة
  await go('#/products');
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/3-product-cards.png`);
  log('✓ 3-product-cards');

  // 4) كشف حساب بقيم الحركات
  const cust = await browser.evaluate(`(async () => {
    const { listProducts } = await import('/src/repositories/products.js');
    const { listCustomers } = await import('/src/repositories/customers.js');
    const { applyMovement, MOVEMENT } = await import('/src/repositories/inventory.js');
    const { tx, put } = await import('/src/db/db.js');
    const { STORES } = await import('/src/db/schema.js');

    const products = (await listProducts()).filter((p) => p.isActive !== false && p.quantity > 6);
    const customers = await listCustomers();
    const c = customers[0];
    const plan = [[18, [0, 1]], [9, [2, 3, 4]], [2, [5]]];

    for (const [daysAgo, idxs] of plan) {
      const refId = 'iss_v_' + daysAgo;
      const created = await tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
        const out = [];
        for (const i of idxs) {
          const p = products[i % products.length];
          const r = await applyMovement(stores, {
            productId: p.id, delta: -3, type: MOVEMENT.OUT, reason: 'صرف لعميل',
            note: 'صرف إلى ' + c.name, refType: 'iss', refId,
            customerId: c.id, customerName: c.name,
            enteredQty: 3, enteredUnit: 'piece', unitsPerBox: p.unitsPerBox ?? null,
            unitPriceAtMovement: p.priceMinor || 0,
          });
          out.push(r.movement);
        }
        return out;
      });
      const d = new Date(Date.now() - daysAgo * 86400000);
      const iso = d.toISOString(); const dk = iso.slice(0, 10);
      await tx(STORES.inventoryMovements, 'readwrite', async (stores) => {
        for (const m of created) await put(stores[STORES.inventoryMovements], { ...m, createdAt: iso, dayKey: dk });
      });
    }
    return c.id;
  })()`);

  await go(`#/statement/${cust}`, 1500);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/4-statement-values.png`);
  log('✓ 4-statement-values');

  log('layout:', await browser.evaluate("JSON.stringify({inner:innerWidth, scroll:document.documentElement.scrollWidth})"));
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter((m) => m.type === 'error').map((m) => m.text)];
  log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 5).join(' | ') : 'no console errors');
} finally {
  await browser.close();
  server.close();
}
