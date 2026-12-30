import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8859, OUT = '/downloads/skoon-m7';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(1200);
  await browser.evaluate('window.location.reload()');
  await sleep(900);
  await browser.waitFor("!!document.querySelector('.home-actions')", { label: 'home' });
  await sleep(1200);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/1-home.png`);
  const kpis = await browser.evaluate("JSON.stringify([...document.querySelectorAll('.kpi')].map(k=>k.innerText.replace(/\\n/g,' ')))");
  console.log('kpis:', kpis);
  const errs = [...browser.pageErrors, ...browser.consoleMessages.filter(m=>m.type==='error').map(m=>m.text)];
  console.log(errs.length ? 'ERRORS: '+[...new Set(errs)].slice(0,3).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
