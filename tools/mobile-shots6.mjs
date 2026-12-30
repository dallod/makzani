import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8854, OUT = '/downloads/skoon-m6';
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
const log = (...a) => console.log(...a);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/products`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  const go = async (h, w = 1300) => { await browser.evaluate("window.location.hash='#/__x'"); await sleep(150); await browser.evaluate(`window.location.hash='${h}'`); await sleep(w); };
  const clean = () => browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");

  // 1) شاشة التوريد: هيدر الشحنة
  await go('#/supply', 1500);
  await browser.evaluate("document.querySelector('.issue__cust')?.click()"); await sleep(700);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()"); await sleep(600);
  await clean();
  await browser.screenshot(`${OUT}/1-shipment-header.png`); log('✓1');

  // 2) شيت صنف جديد + منع تكرار الكود
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('صنف جديد')); b?.click(); })()`);
  await sleep(600);
  await browser.evaluate(`(() => {
    const set = (name, value) => { const el=document.querySelector('[name="'+name+'"]'); if(!el) return false; el.value=value; el.dispatchEvent(new Event('input',{bubbles:true})); return true; };
    set('qa-code','SKU-1001'); set('qa-name','صنف تجريبي جديد'); set('qa-price','30'); set('qa-box','12');
    const sel=document.querySelector('[name="qa-category"]'); if(sel){ sel.selectedIndex=1; sel.dispatchEvent(new Event('change',{bubbles:true})); }
  })()`);
  await sleep(300);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('#modal-region button')].find(x=>x.textContent.includes('حفظ وإضافة')); b?.click(); })()`);
  await sleep(900);
  await clean();
  await browser.screenshot(`${OUT}/2-quickadd-duplicate.png`); log('✓2');

  // 3) كود جديد صحيح → يتحول لسطر
  await browser.evaluate(`(() => {
    const set = (name, value) => { const el=document.querySelector('[name="'+name+'"]'); if(!el) return; el.value=value; el.dispatchEvent(new Event('input',{bubbles:true})); };
    set('qa-code','SHY-900'); set('qa-name','شاي أخضر 100 جم'); set('qa-price','45'); set('qa-box','10');
  })()`);
  await sleep(200);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('#modal-region button')].find(x=>x.textContent.includes('حفظ وإضافة')); b?.click(); })()`);
  await sleep(1100);
  await browser.evaluate(`(() => { const t=[...document.querySelectorAll('.section-title')].find(e=>e.textContent.includes('الأصناف في هذه العملية')); t?.scrollIntoView({block:'start'}); })()`);
  await sleep(500); await clean();
  await browser.screenshot(`${OUT}/3-quickadd-line.png`); log('✓3');

  // 4) ترحيل شحنة كاملة
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('.cart-bar button')].pop(); b?.click(); })()`);
  await sleep(1500); await clean();
  await browser.screenshot(`${OUT}/4-shipment-saved.png`); log('✓4');

  // 5) شاشة الصنف: كود مكرر
  const pid = JSON.parse(await browser.evaluate(`(async () => { const { listProducts } = await import('/src/repositories/products.js'); const rows = await listProducts(); return JSON.stringify({ id: rows[0].id, code: rows[0].code }); })()`));
  await go(`#/products/${pid.id}/edit`, 1500);
  await browser.evaluate(`(() => { const el=document.querySelector('[name="code"]'); el.value='sku-1002'; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('blur',{bubbles:true})); el.scrollIntoView({block:'center'}); })()`);
  await sleep(900); await clean();
  await browser.screenshot(`${OUT}/5-code-duplicate.png`); log('✓5');

  // 6) الجرد بالصندوق
  await go('#/inventory', 1500);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('جرد المخزون')); b?.click(); })()`);
  await sleep(900); await clean();
  await browser.screenshot(`${OUT}/6-count.png`); log('✓6');

  log('layout:', await browser.evaluate("JSON.stringify({inner:innerWidth, scroll:document.documentElement.scrollWidth})"));
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter(m => m.type === 'error').map(m => m.text)];
  log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 5).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
