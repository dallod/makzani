import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8862;
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  // انتظر تفعيل الـSW
  const ready = await browser.evaluate(`(async () => {
    if (!('serviceWorker' in navigator)) return 'no-sw';
    const reg = await navigator.serviceWorker.ready;
    return reg.active ? 'active' : 'pending';
  })()`);
  console.log('sw:', ready);
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(1500);
  // اقطع الشبكة
  await browser.send('Network.enable', {});
  await browser.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await sleep(400);
  await browser.evaluate('window.location.reload()');
  await sleep(2500);
  const state = await browser.evaluate(`JSON.stringify({
    online: navigator.onLine,
    booted: !!window.__APP_BOOTED__,
    home: !!document.querySelector('.home-actions'),
    title: document.title,
    kpis: [...document.querySelectorAll('.kpi')].length,
  })`);
  console.log('offline state:', state);
  // تنقّل أوفلاين
  await browser.evaluate("window.location.hash = '#/supply'"); await sleep(1400);
  console.log('supply offline:', await browser.evaluate("document.body.innerText.includes('استلام شحنة') ? 'ok' : 'FAIL'"));
  await browser.evaluate("window.location.hash = '#/products'"); await sleep(1400);
  console.log('products offline:', await browser.evaluate("document.querySelectorAll('.pcard').length"));
  await browser.evaluate("window.location.hash = '#/reports'"); await sleep(1600);
  console.log('reports offline:', await browser.evaluate("document.body.innerText.includes('حركة الأصناف') ? 'ok' : 'FAIL'"));
  await browser.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter(m => m.type === 'error').map(m => m.text)];
  console.log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 5).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
