import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8866, OUT = '/downloads/skoon-m8';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/products`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(900);
  await browser.evaluate('window.location.reload()'); await sleep(1500);
  const id = JSON.parse(await browser.evaluate(`(async () => { const { listProducts } = await import('/src/repositories/products.js'); const rows = await listProducts(); return JSON.stringify({ id: rows[0].id }); })()`)).id;
  await browser.evaluate("window.location.hash='#/__x'"); await sleep(150);
  await browser.evaluate(`window.location.hash='#/products/${id}/edit'`); await sleep(1600);
  // كارت التسعير في النص
  await browser.evaluate(`(() => { const el=document.querySelector('input[name="cost"]'); el?.closest('.field')?.scrollIntoView({block:'center'}); })()`);
  await sleep(500);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/7-price-field.png`);
  // آخر الصفحة
  await browser.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)");
  await sleep(500);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/8-form-bottom.png`);
  const info = await browser.evaluate(`(() => {
    const bar = document.querySelector('.form-actions').getBoundingClientRect();
    const cards = [...document.querySelectorAll('.card')];
    const last = cards[cards.length-1].getBoundingClientRect();
    const cost = document.querySelector('input[name="cost"]');
    const name = document.querySelector('input[name="name"]');
    const px = (el) => { const s=getComputedStyle(el); return [s.color, s.fontWeight, s.fontSize].join(' / '); };
    return JSON.stringify({
      lastCardBottom: Math.round(last.bottom), barTop: Math.round(bar.top),
      gap: Math.round(bar.top - last.bottom), scrolledTo: Math.round(scrollY), maxScroll: Math.round(document.documentElement.scrollHeight - innerHeight),
      costValue: cost.value, costStyle: px(cost), nameStyle: px(name),
    });
  })()`);
  console.log('bottom check:', info);
  const errs = [...browser.pageErrors, ...browser.consoleMessages.filter(m=>m.type==='error').map(m=>m.text)];
  console.log(errs.length ? 'ERRORS: '+[...new Set(errs)].slice(0,3).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
