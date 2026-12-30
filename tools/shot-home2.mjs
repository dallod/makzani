import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8867, OUT = '/downloads/skoon-m8';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(900);
  await browser.evaluate('window.location.reload()'); await sleep(1800);
  await browser.waitFor("!!document.querySelector('.home-actions')", { label: 'home' });
  // سجّل رسالة التذكير كما تظهر
  const toast = await browser.evaluate("document.getElementById('toast-region')?.innerText || ''");
  console.log('toast text:', JSON.stringify(toast.slice(0, 160)));
  await browser.screenshot(`${OUT}/9-home-export.png`);
  console.log('export button:', await browser.evaluate("[...document.querySelectorAll('button')].some(b=>b.textContent.includes('صدّر نسخة'))"));
  const errs = [...browser.pageErrors, ...browser.consoleMessages.filter(m=>m.type==='error').map(m=>m.text)];
  console.log(errs.length ? 'ERRORS: '+[...new Set(errs)].slice(0,3).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
