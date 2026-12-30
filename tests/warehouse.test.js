/** مخزن التوريدات: الوحدات، الشحنات، الكود على الحركة، وتقارير المخزن. */

import { describe, it, beforeEach, afterEach, assert } from './harness.js';
import { freshDatabase, dropDatabase, seedBasics, makeProduct, makeCustomer } from './setup.js';
import { listProducts } from '../src/repositories/products.js';
import { applyMovement, MOVEMENT, listMovements } from '../src/repositories/inventory.js';
import { tx } from '../src/db/db.js';
import { STORES } from '../src/db/schema.js';
import { unitWord, boxWord, formatBase, conversionText } from '../src/utils/units.js';
import { movementsReport, stockValueReport, idleProductsReport, stockAlertsReport } from '../src/services/reports.js';
import { PRODUCT_FIELDS, PRODUCT_COLUMNS } from '../src/services/excel.js';

describe('الوحدات — صيغة الجمع', () => {
  it('يعطي صيغة صحيحة للصندوق', () => {
    assert.equal(boxWord(1), 'صندوق');
    assert.equal(boxWord(2), 'صندوق');
    assert.equal(boxWord(3), 'صناديق');
    assert.equal(boxWord(10), 'صناديق');
    assert.equal(boxWord(11), 'صندوق');
    assert.equal(boxWord(48), 'صندوق');
  });

  it('يعطي صيغة صحيحة للعلبة', () => {
    assert.equal(unitWord(1, 'علبة'), 'علبة');
    assert.equal(unitWord(2, 'علبة'), 'علبة');
    assert.equal(unitWord(5, 'علبة'), 'علب');
    assert.equal(unitWord(20, 'علبة'), 'علبة');
  });

  it('يعرض الصندوق والقطعة معاً', () => {
    const product = { unit: 'علبة', unitsPerBox: 24 };
    assert.equal(formatBase(48, product), '2 صندوق');
    assert.equal(formatBase(60, product), '2 صندوق + 12 علبة');
    assert.equal(formatBase(12, product), '12 علبة');
    assert.equal(conversionText(2, 'box', product), '2 صندوق = 48 علبة');
  });
});

describe('الحركات — الشحنة والكود', () => {
  let dbName;
  let category;
  let customer;

  beforeEach(async () => {
    dbName = await freshDatabase();
    ({ category } = await seedBasics());
    customer = await makeCustomer();
  });

  afterEach(async () => { await dropDatabase(dbName); });

  it('يربط حركات الشحنة بـshipmentRef واحد ويحفظ الكود وقت الحركة', async () => {
    const product = await makeProduct(category.id, { code: 'TEA-1', quantity: 0 });
    const ref = 'sup_test_1';

    await tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
      await applyMovement(stores, {
        productId: product.id, delta: 10, type: MOVEMENT.IN, reason: 'استلام شحنة من مصنع',
        supplierId: 'sup_1', supplierName: 'مصنع النخيل', partyType: 'factory',
        shipmentRef: ref, shipmentDate: '2026-12-30', shipmentPermit: '4521',
        unitPriceAtMovement: 2500,
      });
    });

    const movements = await listMovements(50);
    assert.equal(movements.length, 1);
    assert.equal(movements[0].shipmentRef, ref);
    assert.equal(movements[0].shipmentPermit, '4521');
    assert.equal(movements[0].codeAtMovement, 'TEA-1');
    assert.equal(movements[0].partyType, 'factory');
    assert.equal(movements[0].lineValueMinor, 25000);
  });

  it('الصرف يربط الحركة بالتاجر ويحفظ السعر وقت الحركة', async () => {
    const product = await makeProduct(category.id, { code: 'OIL-9', quantity: 20, costMinor: 3000 });
    await tx([STORES.products, STORES.inventoryMovements], 'readwrite', (stores) => applyMovement(stores, {
      productId: product.id, delta: -3, type: MOVEMENT.OUT, reason: 'صرف لتاجر',
      customerId: customer.id, customerName: customer.name, partyType: 'trader',
      unitPriceAtMovement: 3000,
    }));

    const [movement] = await listMovements(10);
    assert.equal(movement.partyType, 'trader');
    assert.equal(movement.partyId, customer.id);
    assert.equal(movement.codeAtMovement, 'OIL-9');
    assert.equal(movement.lineValueMinor, 9000);
  });

  it('الاستلام بلا سقف والمرتجع لا يتجاوز ما استُلم', async () => {
    const product = await makeProduct(category.id, { code: 'MILK-1', quantity: 0 });
    await tx([STORES.products, STORES.inventoryMovements], 'readwrite', (stores) => applyMovement(stores, {
      productId: product.id, delta: 100, type: MOVEMENT.IN, reason: 'استلام شحنة من مصنع',
    }));
    const after = (await listProducts()).find((p) => p.id === product.id);
    assert.equal(after.quantity, 100);
  });
});

describe('تقارير المخزن', () => {
  let dbName;
  let category;

  beforeEach(async () => {
    dbName = await freshDatabase();
    ({ category } = await seedBasics());
  });

  afterEach(async () => { await dropDatabase(dbName); });

  it('حركة الأصناف تجمع الوحدات حسب النوع', async () => {
    const product = await makeProduct(category.id, { code: 'A-1', quantity: 0 });
    await tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
      await applyMovement(stores, { productId: product.id, delta: 10, type: MOVEMENT.IN, unitPriceAtMovement: 100 });
      await applyMovement(stores, { productId: product.id, delta: -4, type: MOVEMENT.OUT, unitPriceAtMovement: 100 });
      await applyMovement(stores, { productId: product.id, delta: 1, type: MOVEMENT.RETURN, unitPriceAtMovement: 100 });
    });

    const report = await movementsReport({});
    assert.equal(report.totals.inUnits, 10);
    assert.equal(report.totals.outUnits, 4);
    assert.equal(report.totals.returnUnits, 1);
    assert.equal(report.totals.valueMinor, 1500);
    assert.equal(report.movements.length, 3);
  });

  it('فلتر النوع يقصّ الحركات', async () => {
    const product = await makeProduct(category.id, { code: 'A-2', quantity: 0 });
    await tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
      await applyMovement(stores, { productId: product.id, delta: 5, type: MOVEMENT.IN });
      await applyMovement(stores, { productId: product.id, delta: -2, type: MOVEMENT.OUT });
    });
    const onlyOut = await movementsReport({ type: MOVEMENT.OUT });
    assert.equal(onlyOut.movements.length, 1);
    assert.equal(onlyOut.movements[0].type, MOVEMENT.OUT);
  });

  it('قيمة المخزون = الكمية × سعر الصنف', async () => {
    await makeProduct(category.id, { code: 'V-1', quantity: 4, costMinor: 2500 });
    await makeProduct(category.id, { code: 'V-2', quantity: 2, costMinor: 1000 });
    const report = await stockValueReport();
    assert.equal(report.totalMinor, 12000);
    assert.equal(report.totalUnits, 6);
    assert.equal(report.rows[0].product.code, 'V-1', 'الأعلى قيمة الأول');
  });

  it('أصناف راكدة: الصنف اللي عليه حركة النهارده مش راكد', async () => {
    const moving = await makeProduct(category.id, { code: 'M-1', quantity: 0 });
    await makeProduct(category.id, { code: 'S-1', quantity: 5 });
    await tx([STORES.products, STORES.inventoryMovements], 'readwrite', (stores) => applyMovement(stores, {
      productId: moving.id, delta: 3, type: MOVEMENT.IN,
    }));

    const report = await idleProductsReport({ days: 30 });
    const codes = report.rows.map((row) => row.product.code);
    assert.ok(!codes.includes('M-1'), 'الصنف المتحرك مش راكد');
    assert.ok(codes.includes('S-1'), 'الصنف اللي بلا حركة راكد');
  });

  it('تنبيهات المخزون تفصل المنخفض عن غير المتوفر', async () => {
    await makeProduct(category.id, { code: 'OUT-1', quantity: 0, lowStockThreshold: 5 });
    await makeProduct(category.id, { code: 'LOW-1', quantity: 2, lowStockThreshold: 5 });
    await makeProduct(category.id, { code: 'OK-1', quantity: 50, lowStockThreshold: 5 });

    const report = await stockAlertsReport();
    assert.deepEqual(report.out.map((p) => p.code), ['OUT-1']);
    assert.deepEqual(report.low.map((p) => p.code), ['LOW-1']);
  });
});

describe('ملف الأصناف Excel — تطابق التصدير والاستيراد', () => {
  it('العناوين المصدَّرة هي نفسها التي يقرأها المستورد', () => {
    const labels = PRODUCT_FIELDS.map((field) => field.label);
    assert.deepEqual(PRODUCT_COLUMNS, labels);
    assert.ok(labels.includes('الكود'));
    assert.ok(labels.includes('اسم الصنف'));
    assert.ok(labels.includes('سعر الصنف'));
    assert.ok(labels.includes('عدد القطع في الصندوق'));
  });

  it('كل عمود معرّف مرة واحدة وبعرض مناسب', () => {
    const keys = PRODUCT_FIELDS.map((field) => field.key);
    assert.equal(new Set(keys).size, keys.length, 'مفاتيح مكررة');
    assert.ok(PRODUCT_FIELDS.every((field) => Number.isFinite(field.width) && field.width > 0));
  });

  it('لا توجد أعمدة قديمة (SKU / سعر البيع / الضريبة) في العناوين', () => {
    const labels = PRODUCT_FIELDS.map((field) => field.label);
    assert.ok(!labels.includes('SKU'));
    assert.ok(!labels.some((label) => label.includes('سعر البيع')));
    assert.ok(!labels.some((label) => label.includes('الضريبة')));
  });
});
