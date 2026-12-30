import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8855;
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/supply`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(1200);
  await browser.evaluate("document.querySelector('.issue__cust')?.click()"); await sleep(600);
  await browser.evaluate("document.querySelectorAll('#modal-region .issue__cust')[0]?.click()"); await sleep(600);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('صنف جديد')); b?.click(); })()`);
  await sleep(500);
  const filled = await browser.evaluate(`(() => {
    const set = (name, value) => { const el=document.querySelector('[name="'+name+'"]'); if(!el) return name+':missing'; el.value=value; el.dispatchEvent(new Event('input',{bubbles:true})); return name+':ok'; };
    const out = [set('qa-code','SHY-900'), set('qa-name','شاي أخضر 100 جم'), set('qa-price','45'), set('qa-box','10')];
    const sel=document.querySelector('[name="qa-category"]'); if(sel){ sel.selectedIndex=1; sel.dispatchEvent(new Event('change',{bubbles:true})); out.push('cat:'+sel.value); }
    return out.join(' ');
  })()`);
  console.log('filled:', filled);
  await browser.evaluate(`(() => { const b=[...document.querySelectorAll('#modal-region button')].find(x=>x.textContent.includes('حفظ وإضافة')); b?.click(); })()`);
  await sleep(1200);
  console.log('modal open?', await browser.evaluate("document.getElementById('modal-region').hidden === false"));
  console.log('modal text:', (await browser.evaluate("document.getElementById('modal-region').innerText")).slice(0, 300).replace(/\n/g, ' | '));
  console.log('toast:', await browser.evaluate("document.getElementById('toast-region')?.innerText || ''"));
  console.log('lines:', (await browser.evaluate("document.body.innerText")).match(/الأصناف في هذه العملية[\s\S]{0,120}/)?.[0]?.replace(/\n/g,' | '));
  console.log('bar hidden:', await browser.evaluate("document.querySelector('.cart-bar')?.hidden"));
  const errs = [...browser.pageErrors, ...browser.consoleMessages.filter(m=>m.type==='error').map(m=>m.text)];
  console.log(errs.length ? 'ERRORS: '+[...new Set(errs)].slice(0,3).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
