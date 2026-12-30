import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8858, OUT = '/downloads/skoon-m7';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
const log = (...a) => console.log(...a);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(1500);
  const go = async (hash, w = 1500) => { await browser.evaluate("window.location.hash='#/__x'"); await sleep(150); await browser.evaluate(`window.location.hash='${hash}'`); await sleep(w); };
  const clean = () => browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");

  await clean();
  await browser.screenshot(`${OUT}/1-home.png`); log('✓1 home');

  // استلام شحنة
  await go('#/supply', 1600);
  await browser.evaluate("document.querySelector('.issue__cust')?.click()"); await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()"); await sleep(600);
  await clean();
  await browser.screenshot(`${OUT}/2-receive.png`); log('✓2 receive');

  // صرف لتاجر + كود غير مسجل
  await go('#/issue', 1600);
  await browser.evaluate("document.querySelector('.issue__cust')?.click()"); await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()"); await sleep(600);
  await browser.evaluate(`(() => { const i=document.querySelector('.main input[type="search"]'); i.value='XYZ-999'; i.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await sleep(800); await clean();
  await browser.screenshot(`${OUT}/3-issue-unknown-code.png`); log('✓3 issue unknown');

  // مرتجع
  await go('#/returns', 1600);
  await clean();
  await browser.screenshot(`${OUT}/4-returns.png`); log('✓4 returns');

  // كشف حساب تاجر
  const cid = JSON.parse(await browser.evaluate(`(async () => { const { listCustomers } = await import('/src/repositories/customers.js'); const rows = await listCustomers(); return JSON.stringify({ id: rows[0].id }); })()`)).id;
  await go(`#/statement/${cid}`, 1600);
  await clean();
  await browser.screenshot(`${OUT}/5-statement.png`); log('✓5 statement');

  // التجار
  await go('#/parties', 1400);
  await clean();
  await browser.screenshot(`${OUT}/6-traders.png`); log('✓6 traders');

  log('layout:', await browser.evaluate("JSON.stringify({inner:innerWidth, scroll:document.documentElement.scrollWidth})"));
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter(m => m.type === 'error').map(m => m.text)];
  log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 4).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
