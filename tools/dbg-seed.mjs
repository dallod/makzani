import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8860;
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  console.log('before:', await browser.evaluate(`(async () => { const { listProducts } = await import('/src/repositories/products.js'); const { isEmptyDatabase } = await import('/src/db/seed.js'); return JSON.stringify({ empty: await isEmptyDatabase(), count: (await listProducts()).length }); })()`));
  console.log('seed:', await browser.evaluate(`(async () => { const { seedDemoData } = await import('/src/db/seed.js'); try { await seedDemoData(); return 'seeded'; } catch (e) { return 'ERR ' + e.message; } })()`));
  await sleep(800);
  console.log('after:', await browser.evaluate(`(async () => { const { listProducts } = await import('/src/repositories/products.js'); const rows = await listProducts(); return JSON.stringify({ count: rows.length, first: rows[0] && { name: rows[0].name, code: rows[0].code, qty: rows[0].quantity } }); })()`));
} finally { await browser.close(); server.close(); }
