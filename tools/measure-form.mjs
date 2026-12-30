import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8865;
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/products`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(900);
  await browser.evaluate('window.location.reload()'); await sleep(1500);
  const id = JSON.parse(await browser.evaluate(`(async () => { const { listProducts } = await import('/src/repositories/products.js'); const rows = await listProducts(); return JSON.stringify({ id: rows[0].id }); })()`)).id;
  await browser.evaluate("window.location.hash='#/__x'"); await sleep(150);
  await browser.evaluate(`window.location.hash='#/products/${id}/edit'`); await sleep(1600);
  const info = await browser.evaluate(`(() => {
    const bar = document.querySelector('.form-actions');
    const barRect = bar ? bar.getBoundingClientRect() : null;
    const inputs = [...document.querySelectorAll('input.input')];
    const nameInput = inputs.find(i => i.name === 'name');
    const costInput = inputs.find(i => i.name === 'cost');
    const cs = (el) => { const s = getComputedStyle(el); return { color: s.color, weight: s.fontWeight, opacity: s.opacity, size: s.fontSize }; };
    // آخر عنصر في الفورم
    const cards = [...document.querySelectorAll('.card')];
    const last = cards[cards.length - 1];
    const lastRect = last ? last.getBoundingClientRect() : null;
    window.scrollTo(0, document.documentElement.scrollHeight);
    return JSON.stringify({
      barHeight: barRect ? Math.round(barRect.height) : null,
      barBottom: barRect ? Math.round(barRect.bottom) : null,
      navTop: (() => { const n = document.querySelector('.bottom-nav, nav.tabbar, .tabbar'); return n ? Math.round(n.getBoundingClientRect().top) : null; })(),
      name: nameInput ? { value: nameInput.value, ...cs(nameInput) } : null,
      cost: costInput ? { value: costInput.value, ...cs(costInput) } : null,
      costPlaceholder: costInput ? costInput.placeholder : null,
      docH: document.documentElement.scrollHeight,
      lastCardTop: lastRect ? Math.round(lastRect.top) : null,
    });
  })()`);
  console.log('info:', info);
  await sleep(400);
  const after = await browser.evaluate(`(() => {
    const bar = document.querySelector('.form-actions');
    const last = [...document.querySelectorAll('.card')].pop();
    const r = last.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    return JSON.stringify({ lastCardBottom: Math.round(r.bottom), barTop: Math.round(b.top), overlap: Math.round(r.bottom - b.top), scrollY: Math.round(scrollY), maxScroll: Math.round(document.documentElement.scrollHeight - innerHeight) });
  })()`);
  console.log('after scroll:', after);
} finally { await browser.close(); server.close(); }
