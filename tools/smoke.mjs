import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8861, OUT = '/downloads/skoon-m8';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(900);
  await browser.evaluate('window.location.reload()'); await sleep(1200);
  await browser.waitFor("!!document.querySelector('.home-actions')", { label: 'home' });
  await sleep(800);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/1-home.png`);
  console.log('home kpis:', await browser.evaluate("JSON.stringify([...document.querySelectorAll('.kpi')].map(k=>k.innerText.replace(/\\n/g,' ')))"));
  const go = async (h, w=1400) => { await browser.evaluate("window.location.hash='#/__x'"); await sleep(150); await browser.evaluate(`window.location.hash='${h}'`); await sleep(w); };
  await go('#/reports', 1800);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/2-reports.png`);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('.catbar__chip')].find(x=>x.textContent.includes('قيمة المخزون')); b?.click(); })()`);
  await sleep(1000); await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/3-reports-value.png`);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('.catbar__chip')].find(x=>x.textContent.includes('راكدة')); b?.click(); })()`);
  await sleep(1000); await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/4-reports-idle.png`);
  for (const path of ['#/products', '#/parties', '#/inventory', '#/settings', '#/backup']) {
    await go(path, 1200);
  }
  console.log('layout:', await browser.evaluate("JSON.stringify({inner:innerWidth, scroll:document.documentElement.scrollWidth})"));
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter(m => m.type === 'error').map(m => m.text)];
  console.log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 6).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
