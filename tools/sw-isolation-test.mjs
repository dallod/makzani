import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8869;
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  const ready = await browser.evaluate(`(async () => { const reg = await navigator.serviceWorker.ready; return reg.active ? 'active' : 'pending'; })()`);
  console.log('sw initial:', ready);

  // 1) جهّز كاش تطبيق تاني + كاش قديم لنفس التطبيق
  const seeded = await browser.evaluate(`(async () => {
    const other = await caches.open('makzani-tawzee-v1');
    await other.put(new Request('./other-app.json'), new Response('{"app":"tawzee"}'));
    const oldMine = await caches.open('makzani-app-v0-old');
    await oldMine.put(new Request('./old.json'), new Response('{"old":true}'));
    for (const legacy of ['makzani-v1-shell', 'makzani-v2-shell', 'makzani-v3-shell', 'sales-v1-shell']) {
      const c = await caches.open(legacy);
      await c.put(new Request('./legacy.json'), new Response('{"legacy":true}'));
    }
    return JSON.stringify(await caches.keys());
  })()`);
  console.log('caches before:', seeded);

  // 2) أعِد التسجيل عشان التفعيل يشتغل من جديد بنفس منطق التنظيف
  const after = await browser.evaluate(`(async () => {
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const reg of regs) await reg.unregister();
    const reg = await navigator.serviceWorker.register('sw2.js', { scope: './' });
    await navigator.serviceWorker.ready;
    // انتظر التفعيل الفعلي للعامل الجديد
    const sw = reg.installing || reg.waiting || reg.active;
    if (sw && sw.state !== 'activated') {
      await new Promise((resolve) => {
        const onState = () => { if (sw.state === 'activated') { sw.removeEventListener('statechange', onState); resolve(); } };
        sw.addEventListener('statechange', onState);
        setTimeout(resolve, 8000);
      });
    }
    await new Promise((r) => setTimeout(r, 2500));
    return JSON.stringify({ state: (reg.active || sw).state, script: (reg.active || sw).scriptURL.split('/').pop(), caches: await caches.keys() });
  })()`);
  const res = JSON.parse(after);
  console.log('after activate:', JSON.stringify(res));

  const legacyGone = ['makzani-v1-shell','makzani-v2-shell','makzani-v3-shell','sales-v1-shell'].every((n) => !res.caches.includes(n));
  console.log('legacy caches deleted:', legacyGone);
  const otherKept = res.caches.includes('makzani-tawzee-v1');
  const oldGone = !res.caches.includes('makzani-app-v0-old');
  const currentKept = res.caches.some((name) => name.startsWith('makzani-app-v4'));
  console.log('tawzee cache kept:', otherKept, '| old own cache deleted:', oldGone, '| current cache:', currentKept);

  // 3) محتوى كاش التطبيق التاني لسه سليم
  const intact = await browser.evaluate(`(async () => {
    const other = await caches.open('makzani-tawzee-v1');
    const res = await other.match(new Request('./other-app.json'));
    return res ? await res.text() : 'MISSING';
  })()`);
  console.log('tawzee content:', intact);

  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter((m) => m.type === 'error').map((m) => m.text)];
  console.log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 3).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
