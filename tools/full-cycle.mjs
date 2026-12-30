import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8863, OUT = '/downloads/skoon-m8';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
const log = (...a) => console.log(...a);
const go = async (h, w = 1500) => { await browser.evaluate("window.location.hash='#/__x'"); await sleep(150); await browser.evaluate(`window.location.hash='${h}'`); await sleep(w); };
const clean = () => browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
const qty = (code) => browser.evaluate(`(async () => { const { listProducts } = await import('/src/repositories/products.js'); const p = (await listProducts()).find(x => x.code === '${code}'); return p ? p.quantity : null; })()`);

try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(900);
  await browser.evaluate('window.location.reload()'); await sleep(1300);

  /* 1) استلام شحنة فيها صنف جديد بكود جديد */
  await go('#/supply', 1600);
  await browser.evaluate("document.querySelector('.issue__cust')?.click()"); await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()"); await sleep(600);
  await browser.evaluate(`(() => { const el=document.querySelector('[aria-label="رقم الإذن أو الفاتورة"]'); el.value='7777'; el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('صنف جديد')); b?.click(); })()`);
  await sleep(600);
  await browser.evaluate(`(() => {
    const set=(n,v)=>{const el=document.querySelector('[name="'+n+'"]'); if(el){el.value=v; el.dispatchEvent(new Event('input',{bubbles:true}));}};
    set('qa-code','NEW-001'); set('qa-name','صنف اختبار الدورة'); set('qa-price','40'); set('qa-box','6');
    const sel=document.querySelector('[name="qa-category"]'); if(sel){sel.selectedIndex=1; sel.dispatchEvent(new Event('change',{bubbles:true}));}
    const b=[...document.querySelectorAll('#modal-region button')].find(x=>x.textContent.includes('حفظ وإضافة')); b?.click();
  })()`);
  await sleep(1200);
  await browser.evaluate(`(() => { const p=[...document.querySelectorAll('.cart-bar button')]; const plus=[...document.querySelectorAll('.line .stepbtn--primary')].pop(); plus?.click(); })()`);
  await sleep(500);
  await clean();
  await browser.screenshot(`${OUT}/1-receive.png`);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('.cart-bar button')].pop(); b?.click(); })()`);
  await sleep(1600);
  log('after receive qty:', await qty('NEW-001'));

  /* 2) صرف لتاجر */
  await go('#/issue', 1600);
  await browser.evaluate("document.querySelector('.issue__cust')?.click()"); await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()"); await sleep(600);
  await browser.evaluate(`(() => { const i=document.querySelector('.main input[type="search"]'); i.value='NEW-001'; i.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await sleep(800);
  await browser.evaluate("document.querySelectorAll('.product-card')[0]?.click()"); await sleep(600);
  await clean();
  await browser.screenshot(`${OUT}/2-issue.png`);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('.cart-bar button')].pop(); b?.click(); })()`);
  await sleep(1600);
  log('after issue qty:', await qty('NEW-001'));

  /* 3) مرتجع */
  await go('#/returns', 1600);
  await browser.evaluate("document.querySelector('.issue__cust')?.click()"); await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()"); await sleep(600);
  await browser.evaluate(`(() => { const i=document.querySelector('.main input[type="search"]'); i.value='NEW-001'; i.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await sleep(800);
  await browser.evaluate("document.querySelectorAll('.product-card')[0]?.click()"); await sleep(600);
  await clean();
  await browser.screenshot(`${OUT}/3-return.png`);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('.cart-bar button')].pop(); b?.click(); })()`);
  await sleep(1600);
  log('after return qty:', await qty('NEW-001'));

  /* 4) كشف حساب */
  const custId = JSON.parse(await browser.evaluate(`(async () => { const { listCustomers } = await import('/src/repositories/customers.js'); const rows = await listCustomers(); const p = (await import('/src/repositories/products.js')).listProducts; return JSON.stringify({ id: rows[0].id, name: rows[0].name }); })()`)).id;
  await go(`#/statement/${custId}`, 1700);
  await clean();
  await browser.screenshot(`${OUT}/4-statement.png`);
  log('statement rows:', await browser.evaluate("document.querySelectorAll('.stmt__row, .pcard').length"));

  /* 5) جرد: اضبط الكمية على 5 */
  const adjust = await browser.evaluate(`(async () => {
    const { listProducts } = await import('/src/repositories/products.js');
    const { recordStocktake } = await import('/src/repositories/inventory.js');
    const p = (await listProducts()).find(x => x.code === 'NEW-001');
    const before = p.quantity;
    await recordStocktake({ productId: p.id, countedQuantity: 5, note: 'جرد اختبار الدورة' });
    const after = (await listProducts()).find(x => x.code === 'NEW-001').quantity;
    return JSON.stringify({ before, after });
  })()`);
  log('stocktake:', adjust);

  /* 6) تصدير ثم استيراد */
  const roundtrip = await browser.evaluate(`(async () => {
    const { buildBackupPayload, restoreBackup, clearAllData } = await import('/src/services/backup.js');
    const { listProducts } = await import('/src/repositories/products.js');
    const payload = await buildBackupPayload();
    const before = (await listProducts()).length;
    const json = JSON.stringify(payload);
    const parsed = JSON.parse(json);
    await clearAllData({ keepBackups: true });
    const empty = (await listProducts()).length;
    await restoreBackup(parsed, { autoBackup: false });
    const after = (await listProducts()).length;
    const restored = (await listProducts()).find(x => x.code === 'NEW-001');
    return JSON.stringify({ bytes: json.length, format: parsed.format, before, empty, after, newItemQty: restored && restored.quantity, movements: (parsed.data.inventoryMovements || []).length });
  })()`);
  log('backup roundtrip:', roundtrip);

  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`); await sleep(2000);
  await clean();
  await browser.screenshot(`${OUT}/5-home-final.png`);

  log('layout:', await browser.evaluate("JSON.stringify({inner:innerWidth, scroll:document.documentElement.scrollWidth})"));
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter(m => m.type === 'error').map(m => m.text)];
  log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 5).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
