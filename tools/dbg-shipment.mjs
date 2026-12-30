import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8856, OUT = '/downloads/skoon-m6';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/supply`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(1200);
  await browser.evaluate("document.querySelector('.issue__cust')?.click()"); await sleep(600);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()"); await sleep(600);
  // رقم إذن
  await browser.evaluate(`(() => { const el=document.querySelector('[aria-label="رقم الإذن أو الفاتورة"]'); el.value='4521'; el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  // سطرين
  await browser.evaluate(`(() => { const c=document.querySelectorAll('.product-card'); c[0]?.click(); c[1]?.click(); c[1]?.click(); })()`);
  await sleep(700);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('.cart-bar button')].pop(); b?.click(); })()`);
  await sleep(1600);
  const state = await browser.evaluate(`(async () => {
    const { tx, getAll } = await import('/src/db/db.js');
    const { STORES } = await import('/src/db/schema.js');
    const shipments = await tx(STORES.shipments, 'readonly', (s) => getAll(s[STORES.shipments]));
    const moves = await tx(STORES.inventoryMovements, 'readonly', (s) => getAll(s[STORES.inventoryMovements]));
    const withShip = moves.filter((m) => m.shipmentRef);
    return JSON.stringify({
      shipments: shipments.map((s) => ({ ref: s.ref, permit: s.permit, date: s.date, supplier: s.supplierName, lines: s.lineCount, units: s.units, value: s.totalValueMinor })),
      moves: withShip.map((m) => ({ code: m.codeAtMovement, qty: m.quantity, permit: m.shipmentPermit, ref: m.shipmentRef, day: m.shipmentDate })),
    });
  })()`);
  console.log('STATE:', state);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.evaluate(`(() => { const t=[...document.querySelectorAll('.section-title')].find(e=>e.textContent.includes('آخر عمليات')); t?.scrollIntoView({block:'center'}); })()`);
  await sleep(500);
  await browser.screenshot(`${OUT}/7-shipment-recent.png`);
  const errs = [...browser.pageErrors, ...browser.consoleMessages.filter(m=>m.type==='error').map(m=>m.text)];
  console.log(errs.length ? 'ERRORS: '+[...new Set(errs)].slice(0,3).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
