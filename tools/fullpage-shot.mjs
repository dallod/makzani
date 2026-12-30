import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8853, OUT = '/downloads/skoon-m5';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/products`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  const id = JSON.parse(await browser.evaluate(`(async () => { const { listProducts } = await import('/src/repositories/products.js'); const rows = await listProducts(); return JSON.stringify({ id: (rows.find(p=>p.unitsPerBox)||rows[0]).id }); })()`)).id;
  await browser.evaluate("window.location.hash = '#/__x'"); await sleep(150);
  await browser.evaluate(`window.location.hash = '#/products/${id}/edit'`); await sleep(1500);
  await browser.setViewport(390, 1900, true);
  await sleep(600);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/5-form-fullpage.png`);
  const info = await browser.evaluate(`(() => { const btn=[...document.querySelectorAll('button')].find(b=>/حفظ/.test(b.textContent)); const nav=document.querySelector('.bottom-nav,nav.tabbar,.tabbar'); const r=btn?btn.getBoundingClientRect():null; return JSON.stringify({pageH:document.documentElement.scrollHeight, btn:r?{top:Math.round(r.top),bottom:Math.round(r.bottom)}:null, navTop:nav?Math.round(nav.getBoundingClientRect().top):null}); })()`);
  console.log('info:', info);
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter(m=>m.type==='error').map(m=>m.text)];
  console.log(errors.length ? 'ERRORS: '+[...new Set(errors)].slice(0,3).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
