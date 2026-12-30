import { launch, serveStatic, sleep } from './browser.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8791;
const OUT = '/downloads/skoon';

const server = await serveStatic(ROOT, PORT);
const browser = await launch({ headless: true, width: 1680, height: 941 });

try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/inventory`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'الهيكل' });
  const seeded = await browser.evaluate(`(async () => {
    const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js');
    if (await isEmptyDatabase()) { await seedDemoData(); return 'seeded'; }
    return 'already';
  })()`);
  console.log('بيانات:', seeded);
  // أعد رسم الشاشة بالبيانات الجديدة بدون إعادة تحميل الصفحة
  await browser.evaluate("window.location.hash = '#/__reset'");
  await sleep(150);
  await browser.evaluate("window.location.hash = '#/inventory'");
  await sleep(1200);

  // افتح شاشة الجرد الجماعي
  const opened = await browser.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('جرد المخزون'));
    if (!btn) return 'no-button';
    btn.click();
    return 'clicked';
  })()`);
  console.log('فتح الجرد:', opened);
  await sleep(900);

  // غيّر ثلاث كميات عدّ لتظهر فروقات حقيقية
  const changed = await browser.evaluate(`(() => {
    const inputs = [...document.querySelectorAll('.modal input[type="number"], dialog input[type="number"], input[type="number"]')];
    const usable = inputs.filter((i) => i.offsetParent !== null);
    const set = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    const targets = usable.slice(0, 3);
    const info = targets.map((el) => Number(el.value));
    if (targets[0]) set(targets[0], info[0] - 6);
    if (targets[1]) set(targets[1], info[1] + 12);
    if (targets[2]) set(targets[2], info[2] - 2);
    return { count: usable.length, before: info };
  })()`);
  console.log('تعديل الكميات:', JSON.stringify(changed));
  await sleep(700);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/05b-stocktake.png`);
  console.log('✓ 05b-stocktake');

  // شاشة التسوية الفردية (قبل/فعلي/فرق/سبب)
  await browser.evaluate(`(() => {
    const cancel = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'إلغاء');
    if (cancel) cancel.click();
  })()`);
  await sleep(600);
  await browser.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('تسوية مخزون'));
    if (btn) btn.click();
  })()`);
  await sleep(800);
  await browser.evaluate("document.getElementById('toast-region')?.replaceChildren()");
  await browser.screenshot(`${OUT}/05c-adjust.png`);
  console.log('✓ 05c-adjust');

  const errors = [...browser.pageErrors];
  console.log(errors.length ? 'أخطاء: ' + errors.join(' | ') : '✓ لا أخطاء');
} finally {
  await browser.close();
  server.close();
}
