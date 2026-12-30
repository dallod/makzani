import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8857, OUT = '/downloads/skoon-m6';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/inventory`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(2200);
  // افتح قائمة صف فيه صندوق
  const ok = await browser.evaluate(`(async () => {
    const { listProducts } = await import('/src/repositories/products.js');
    const rows = await listProducts();
    const target = rows.find((p) => p.unitsPerBox && p.code === 'SKU-1005') || rows.find((p) => p.unitsPerBox);
    return JSON.stringify({ id: target.id, name: target.name, box: target.unitsPerBox, qty: target.quantity });
  })()`);
  console.log('target:', ok);
  // منيو الصف: أول زرار قائمة إجراءات
  const name = JSON.parse(ok).name;
  const clickMenu = `(() => {
    const row = [...document.querySelectorAll('tr')].find((tr) => tr.textContent.includes(${JSON.stringify(name)}));
    const btn = row ? row.querySelector('.row-menu__btn') : document.querySelector('.row-menu__btn');
    btn?.click();
  })()`;
  await browser.evaluate(clickMenu);
  await sleep(500);
  const menu = await browser.evaluate("document.body.innerText.match(/جرد هذا الصنف/) ? 'menu-open' : 'no-menu'");
  console.log(menu);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('button,[role="menuitem"]')].find(x=>x.textContent.includes('جرد هذا الصنف')); b?.click(); })()`);
  await sleep(800);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('#modal-region .catbar__chip')].find(x=>x.textContent.trim()==='صندوق'); b?.click(); })()`);
  await sleep(500);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/8-count-box.png`);
  console.log('diff:', await browser.evaluate("document.querySelector('#modal-region .field__hint:last-of-type')?.textContent || ''"));
  const errs = [...browser.pageErrors, ...browser.consoleMessages.filter(m=>m.type==='error').map(m=>m.text)];
  console.log(errs.length ? 'ERRORS: '+[...new Set(errs)].slice(0,3).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
