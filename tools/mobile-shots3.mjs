import { launch, serveStatic, sleep } from './browser.mjs';

const PORT = 8821;
const OUT = '/downloads/skoon-m3';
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

  // سجل صرف سابق لعميل واحد، حتى يكون للمرتجع سند
  const demo = await browser.evaluate(`(async () => {
    const { listProducts } = await import('/src/repositories/products.js');
    const { listCustomers } = await import('/src/repositories/customers.js');
    const { applyMovement, MOVEMENT } = await import('/src/repositories/inventory.js');
    const { tx, put } = await import('/src/db/db.js');
    const { STORES } = await import('/src/db/schema.js');

    const products = (await listProducts()).filter((p) => p.isActive !== false && p.quantity > 8);
    const customers = await listCustomers();
    const cust = customers[0];
    const plan = [[26, [0, 1, 2]], [13, [3, 4]], [6, [0, 5, 6]], [1, [1, 2]]];

    for (const [daysAgo, idxs] of plan) {
      const refId = 'iss_demo_' + daysAgo;
      const created = await tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
        const out = [];
        for (const i of idxs) {
          const p = products[i % products.length];
          const r = await applyMovement(stores, {
            productId: p.id, delta: -2, type: MOVEMENT.OUT, reason: 'صرف لعميل',
            note: 'صرف إلى ' + cust.name, refType: 'iss', refId,
            customerId: cust.id, customerName: cust.name,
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
    return { id: cust.id, name: cust.name };
  })()`);
  log('demo customer:', JSON.stringify(demo));

  const go = async (hash, wait = 1300) => {
    await browser.evaluate("window.location.hash = '#/__x'");
    await sleep(150);
    await browser.evaluate(`window.location.hash = '${hash}'`);
    await sleep(wait);
  };

  const pickFirstParty = async () => {
    await browser.evaluate("document.querySelector('.issue__cust')?.click()");
    await sleep(700);
    await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()");
    await sleep(500);
  };

  const addItems = async (idxs) => {
    await browser.evaluate(`(() => {
      const cards = [...document.querySelectorAll('.product-card')];
      ${JSON.stringify(idxs)}.forEach((i) => cards[i]?.click());
    })()`);
    await sleep(500);
  };

  // 1) توريد
  await go('#/supply');
  await pickFirstParty();
  await addItems([0, 1, 2, 3]);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/1-supply.png`);
  log('✓ 1-supply');

  // 2) مرتجع
  await go('#/returns');
  await pickFirstParty();
  await addItems([0, 1]);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/2-returns.png`);
  log('✓ 2-returns');

  // 3) صرف (للتحقق من المساحة أسفل الشريط)
  await go('#/issue');
  await pickFirstParty();
  await addItems([0, 2, 3]);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/3-issue.png`);
  log('✓ 3-issue');

  // 3ب) نفس الشاشة بعد التمرير لآخرها: إثبات أن الشريط لا يغطي آخر صف
  await browser.evaluate("window.scrollTo(0, 99999)");
  await sleep(700);
  log('scroll check:', await browser.evaluate(`(() => {
    const cards = [...document.querySelectorAll('.product-card')];
    const last = cards[cards.length - 1].getBoundingClientRect();
    const bar = document.querySelector('.cart-bar').getBoundingClientRect();
    return JSON.stringify({ lastBottom: Math.round(last.bottom), barTop: Math.round(bar.top), clear: Math.round(bar.top - last.bottom) });
  })()`));
  await browser.screenshot(`${OUT}/3b-issue-bottom.png`);
  log('✓ 3b-issue-bottom');
  await browser.evaluate("window.scrollTo(0, 0)");

  // 4) كشف الحساب بعد قناع التاريخ
  await go(`#/statement/${demo.id}`, 1500);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/4-statement.png`);
  log('✓ 4-statement');

  // 5) العملاء
  await go('#/parties');
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/5-parties.png`);
  log('✓ 5-parties');

  log('layout:', await browser.evaluate("JSON.stringify({inner:innerWidth, scroll:document.documentElement.scrollWidth})"));
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter((m) => m.type === 'error').map((m) => m.text)];
  log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 5).join(' | ') : 'no console errors');
} finally {
  await browser.close();
  server.close();
}
