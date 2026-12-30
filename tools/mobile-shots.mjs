import { launch, serveStatic, sleep } from './browser.mjs';

const PORT = 8801;
const OUT = '/downloads/skoon-m';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);

const log = (...a) => console.log(...a);

try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/products`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });

  const seeded = await browser.evaluate(`(async () => {
    const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js');
    if (await isEmptyDatabase()) { await seedDemoData(); return 'seeded'; }
    return 'already';
  })()`);
  log('seed:', seeded);

  const go = async (hash, wait = 1100) => {
    await browser.evaluate("window.location.hash = '#/__x'");
    await sleep(150);
    await browser.evaluate(`window.location.hash = '${hash}'`);
    await sleep(wait);
  };

  // ---------- 1) الأصناف ----------
  await go('#/products');
  log('overflow:', await browser.evaluate(`JSON.stringify({inner: innerWidth, client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth})`));
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/1-products.png`);
  log('✓ 1-products');

  // ---------- 2) إدارة التصنيفات ----------
  await browser.evaluate(`(() => {
    const btn = [...document.querySelectorAll('.catbar__chip')].find(b => b.textContent.includes('تصنيف'));
    btn?.click();
  })()`);
  await sleep(900);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/2-categories.png`);
  log('✓ 2-categories');
  await browser.evaluate(`document.querySelector('#modal-region .icon-btn')?.click()`);
  await sleep(400);

  // ---------- 3) صرف: عميل + أصناف ----------
  await go('#/issue');
  await browser.evaluate("document.querySelector('.issue__cust')?.click()");
  await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()");
  await sleep(500);
  await browser.evaluate(`(() => {
    const cards = [...document.querySelectorAll('.product-card')];
    [0,1,2,4].forEach((i) => { cards[i]?.click(); });
    cards[0]?.click();
  })()`);
  await sleep(600);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/3-issue.png`);
  log('✓ 3-issue');

  // اعتماد الصرف فعلياً حتى يمتلئ سجل «آخر عمليات الصرف»
  await browser.evaluate(`(() => {
    const btn = [...document.querySelectorAll('.cart-bar .btn')].find(b => b.textContent.includes('صرف'));
    btn?.click();
  })()`);
  await sleep(1800);

  // ---------- 4) صرف بعد الاعتماد ----------
  await browser.evaluate("document.querySelector('.issue__cust')?.click()");
  await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[1]?.click()");
  await sleep(500);
  await browser.evaluate(`(() => {
    const cards = [...document.querySelectorAll('.product-card')];
    [3,5].forEach((i) => { cards[i]?.click(); });
  })()`);
  await sleep(500);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/4-issue-after.png`);
  log('✓ 4-issue-after');

  // ---------- 5) لوحة اختيار العميل ----------
  await browser.evaluate("document.querySelector('.issue__cust')?.click()");
  await sleep(700);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/5-customer-picker.png`);
  log('✓ 5-customer-picker');

  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter((m) => m.type === 'error').map((m) => m.text)];
  log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 6).join(' | ') : 'no console errors');
} finally {
  await browser.close();
  server.close();
}
