import { launch, serveStatic, sleep } from './browser.mjs';

const PORT = 8852;
const OUT = '/downloads/skoon-m5';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
const log = (...a) => console.log(...a);

try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/products`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => {
    const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js');
    if (await isEmptyDatabase()) await seedDemoData();
  })()`);
  const go = async (hash, wait = 1300) => {
    await browser.evaluate("window.location.hash = '#/__x'");
    await sleep(150);
    await browser.evaluate(`window.location.hash = '${hash}'`);
    await sleep(wait);
  };
  const clean = () => browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");

  const id = JSON.parse(await browser.evaluate(`(async () => {
    const { listProducts } = await import('/src/repositories/products.js');
    const rows = await listProducts();
    const p = rows.find((p) => p.unitsPerBox) || rows[0];
    return JSON.stringify({ id: p.id });
  })()`)).id;

  // 1) السعر الواحد + عدد القطع في الصندوق
  await go(`#/products/${id}/edit`, 1400);
  await browser.evaluate(`(() => {
    const input = [...document.querySelectorAll('input')].find((i) => i.name === 'unitsPerBox');
    const host = input ? input.closest('.field') : null;
    if (host) host.scrollIntoView({ block: 'center' }); else window.scrollTo(0, 400);
  })()`);
  await sleep(400); await clean();
  await browser.screenshot(`${OUT}/1-product-form.png`);
  log('✓ 1');

  // 2) آخر الشاشة — زرار الحفظ
  await browser.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)");
  await sleep(400); await clean();
  await browser.screenshot(`${OUT}/2-form-save.png`);
  const saveVisible = await browser.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => /حفظ/.test(b.textContent));
    if (!btn) return 'no-save-button';
    btn.scrollIntoView({ block: 'center' });
    const r = btn.getBoundingClientRect();
    const nav = document.querySelector('.bottom-nav, nav.tabbar, .tabbar');
    const navTop = nav ? nav.getBoundingClientRect().top : innerHeight;
    return JSON.stringify({ top: Math.round(r.top), bottom: Math.round(r.bottom), navTop: Math.round(navTop), clear: r.bottom <= navTop + 1 });
  })()`);
  log('save:', saveVisible);
  await sleep(300); await clean();
  await browser.screenshot(`${OUT}/2-form-save.png`);

  // 3) كروت الأصناف — صيغة الجمع
  await go('#/products');
  await clean();
  await browser.screenshot(`${OUT}/3-cards.png`);
  const texts = await browser.evaluate(`JSON.stringify([...document.querySelectorAll('.pcard__qty')].map((e) => e.textContent.trim()))`);
  log('qty-lines:', texts);
  log('✓ 3');

  // 4) الصرف — صيغة الجمع والتحويل
  await go('#/issue');
  await browser.evaluate("document.querySelector('.issue__cust')?.click()");
  await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()");
  await sleep(500);
  await browser.evaluate(`(() => {
    const chip = [...document.querySelectorAll('.catbar__chip')].find((b) => b.textContent.trim() === 'صندوق');
    chip?.click();
  })()`);
  await sleep(400);
  await browser.evaluate(`(() => {
    const input = document.querySelector('.main input[type="search"]');
    input.value = 'شاي';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(700);
  await browser.evaluate(`(() => { const c = document.querySelectorAll('.product-card'); c[0]?.click(); c[0]?.click(); })()`);
  await sleep(700);
  await browser.evaluate(`(() => {
    const t = [...document.querySelectorAll('.section-title')].find((el) => el.textContent.includes('الأصناف في هذه العملية'));
    if (t) t.scrollIntoView({ block: 'start' });
  })()`);
  await sleep(500); await clean();
  await browser.screenshot(`${OUT}/4-issue.png`);
  log('✓ 4');

  log('layout:', await browser.evaluate("JSON.stringify({inner:innerWidth, scroll:document.documentElement.scrollWidth})"));
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter((m) => m.type === 'error').map((m) => m.text)];
  log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 5).join(' | ') : 'no console errors');
} finally {
  await browser.close();
  server.close();
}
