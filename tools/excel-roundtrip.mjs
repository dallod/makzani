import { launch, serveStatic, sleep } from './browser.mjs';
const PORT = 8868;
const server = await serveStatic('/workspace/SkoonSPA', PORT);
const browser = await launch({ headless: true, width: 390, height: 844 });
await browser.setViewport(390, 844, true);
try {
  await browser.goto(`http://127.0.0.1:${PORT}/index.html#/dashboard`);
  await browser.waitFor("!!document.querySelector('.sidebar')", { label: 'shell' });
  await browser.evaluate(`(async () => { const { isEmptyDatabase, seedDemoData } = await import('/src/db/seed.js'); if (await isEmptyDatabase()) await seedDemoData(); })()`);
  await sleep(1200);

  const out = await browser.evaluate(`(async () => {
    const { PRODUCT_COLUMNS, exportProducts, parseProductsFile, commitProductsImport } = await import('/src/services/excel.js');
    const { listProducts } = await import('/src/repositories/products.js');
    const { clearAllData } = await import('/src/services/backup.js');
    const { writeXlsx, readXlsx } = await import('/src/utils/xlsx.js');

    const before = await listProducts();
    const { listCategories } = await import('/src/repositories/products.js');
    const categories = await listCategories();
    const catName = new Map(categories.map((c) => [c.id, c.name]));
    const sample = before.find((p) => p.unitsPerBox) || before[0];

    // 1) صدّر نفس الصفوف اللي بيصدرها التطبيق
    const rows = [PRODUCT_COLUMNS, ...before.map((product) => ([
      product.code || product.sku || '', product.name, product.barcode || '',
      catName.get(product.categoryId) || '', product.unit, product.unitsPerBox ?? '', product.costMinor / 100,
      product.quantity, product.lowStockThreshold, product.description || '',
      product.isActive === false ? 'لا' : 'نعم',
    ]))];

    // 2) اكتبها ملف xlsx حقيقي واقرأه تاني
    const blob = await writeXlsx(rows, { sheetName: 'الأصناف' });
    const file = new File([blob], 'roundtrip.xlsx', { type: blob.type });
    const parsed = await parseProductsFile(file);

    // 3) امسح كل البيانات واستورد نفس الملف
    await clearAllData({ keepBackups: true });
    const empty = (await listProducts()).length;
    const committed = await commitProductsImport(parsed.valid, { mode: 'skip', createCategories: true });
    const after = await listProducts();
    const restored = after.find((p) => p.code === sample.code);

    return JSON.stringify({
      headers: PRODUCT_COLUMNS,
      before: before.length,
      parsedValid: parsed.valid.length,
      parsedInvalid: parsed.invalid.slice(0, 3),
      empty,
      committed,
      after: after.length,
      sample: { code: sample.code, price: sample.costMinor, box: sample.unitsPerBox ?? null },
      restored: restored ? { code: restored.code, price: restored.costMinor, box: restored.unitsPerBox ?? null, unit: restored.unit } : null,
    });
  })()`);
  const r = JSON.parse(out);
  console.log('headers:', r.headers.join(' | '));
  console.log('counts:', { before: r.before, parsedValid: r.parsedValid, empty: r.empty, after: r.after, committed: r.committed });
  if (r.parsedInvalid.length) console.log('invalid sample:', JSON.stringify(r.parsedInvalid));
  console.log('sample:', JSON.stringify(r.sample), '->', JSON.stringify(r.restored));
  console.log('MATCH:', JSON.stringify(r.sample) === JSON.stringify({ code: r.restored?.code, price: r.restored?.price, box: r.restored?.box }));
  const errors = [...browser.pageErrors, ...browser.consoleMessages.filter(m => m.type === 'error').map(m => m.text)];
  console.log(errors.length ? 'ERRORS: ' + [...new Set(errors)].slice(0, 3).join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
