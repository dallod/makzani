/**
 * بيانات أولية.
 *
 * `ensureBaseData` تعمل دائماً وتنشئ ما لا غنى عنه (فئات المصروفات، أسباب التسوية،
 * الإعدادات الافتراضية) حتى تبدأ الشاشات بقاعدة صالحة.
 * `seedDemoData` اختيارية بالكامل ولا تعمل إلا بطلب صريح من المستخدم.
 */

import { tx, add, getAll, put } from './db.js';
import { STORES } from './schema.js';
import { uid } from '../utils/id.js';
import { toISO, dayKey, addDays } from '../utils/dates.js';
import { DEFAULT_EXPENSE_CATEGORIES } from '../repositories/expenses.js';
import { DEFAULT_REASONS, MOVEMENT, applyMovement } from '../repositories/inventory.js';
import { loadSettings, saveSettings, DEFAULT_SETTINGS } from '../repositories/settings.js';

const PRODUCT_CATEGORIES = [
  { name: 'مشروبات', color: '#1B63E3', icon: 'coffee', sortOrder: 1 },
  { name: 'مواد غذائية', color: '#0E9C8A', icon: 'basket', sortOrder: 2 },
  { name: 'منظفات', color: '#7C5CE0', icon: 'spray', sortOrder: 3 },
  { name: 'ألبان', color: '#0EA5E9', icon: 'coffee', sortOrder: 4 },
  { name: 'معلبات', color: '#D97706', icon: 'package', sortOrder: 5 },
  { name: 'عناية شخصية', color: '#EC4899', icon: 'spray', sortOrder: 6 },
];

/** منتجات مأخوذة من الشاشات المرجعية — للتجربة فقط */
const DEMO_PRODUCTS = [
  ['SKU-1001', 'مياه معدنية 1.5 لتر', 'مشروبات', 'عبوة', 500, 800, 120, 24],
  ['SKU-1002', 'حليب كامل الدسم 1 لتر', 'ألبان', 'عبوة', 1800, 2400, 45, 15],
  ['SKU-1003', 'زيت عباد الشمس 1 لتر', 'مواد غذائية', 'عبوة', 2500, 3200, 37, 12],
  ['SKU-1004', 'سكر أبيض 1 كجم', 'مواد غذائية', 'كيس', 1400, 1800, 60, 20],
  ['SKU-1005', 'شاي ناعم 250 جم', 'مشروبات', 'علبة', 1900, 2500, 88, 25],
  ['SKU-1006', 'مكرونة 400 جم', 'مواد غذائية', 'كيس', 850, 1200, 75, 20],
  ['SKU-1007', 'أرز مصري 1 كجم', 'مواد غذائية', 'كيس', 2100, 2800, 8, 15],
  ['SKU-1008', 'صلصة طماطم 300 جم', 'معلبات', 'علبة', 1000, 1500, 52, 18],
  ['SKU-1009', 'سائل غسيل أطباق 750 مل', 'منظفات', 'عبوة', 1400, 2000, 34, 12],
  ['SKU-1010', 'مسحوق غسيل 2.5 كجم', 'منظفات', 'كيس', 4200, 5500, 6, 10],
  ['SKU-1011', 'شامبو 400 مل', 'عناية شخصية', 'عبوة', 2200, 3000, 41, 12],
  ['SKU-1012', 'معجون أسنان 100 مل', 'عناية شخصية', 'علبة', 1250, 1800, 66, 20],
  ['SKU-1013', 'مناديل تواليت 10 رول', 'منظفات', 'حزمة', 2600, 3500, 25, 10],
  ['SKU-1014', 'مطهر أرضيات 1 لتر', 'منظفات', 'عبوة', 1900, 2700, 29, 12],
  ['SKU-1015', 'بطاطس شيبس 60 جم', 'مواد غذائية', 'كيس', 650, 1000, 93, 30],
  ['SKU-1016', 'قهوة عربية 250 جم', 'مشروبات', 'علبة', 1800, 2500, 44, 15],
  ['SKU-1017', 'تمور سكري فاخر 1 كجم', 'مواد غذائية', 'علبة', 3400, 4500, 18, 10],
  ['SKU-1018', 'جبن شرائح 200 جم', 'ألبان', 'علبة', 1500, 2100, 0, 12],
];

const DEMO_SUPPLIERS = [
  ['شركة الأمانة للتوزيع', '0223456789'],
  ['مؤسسة الرياض للمواد الغذائية', '0114567890'],
  ['مخازن النخيل', '0234567891'],
];

const DEMO_CUSTOMERS = [
  ['أحمد محمد', '0555123456'],
  ['سالم عبدالله', '0501122334'],
  ['محمد الحربي', '0556677889'],
  ['ناصر العتيبي', '0509988776'],
  ['خالد السبيعي', '0553344556'],
  ['مؤسسة الهدى التجارية', '0112233445'],
  ['شركة النور للتجارة', '0113344556'],
];

/* ------------------------------------------------------------------ */

/** ينشئ البيانات المرجعية التي لا يعمل التطبيق بدونها */
export async function ensureBaseData() {
  await tx(
    [STORES.expenseCategories, STORES.adjustmentReasons, STORES.categories],
    'readwrite',
    async (stores) => {
      const existingExpenseCats = await getAll(stores[STORES.expenseCategories]);
      if (existingExpenseCats.length === 0) {
        for (const category of DEFAULT_EXPENSE_CATEGORIES) {
          await add(stores[STORES.expenseCategories], {
            id: uid('ecat'), ...category, createdAt: toISO(),
          });
        }
      }

      const existingReasons = await getAll(stores[STORES.adjustmentReasons]);
      if (existingReasons.length === 0) {
        for (const reason of DEFAULT_REASONS) {
          await add(stores[STORES.adjustmentReasons], {
            id: uid('rsn'), ...reason, isActive: true, createdAt: toISO(),
          });
        }
      }

      const existingCategories = await getAll(stores[STORES.categories]);
      if (existingCategories.length === 0) {
        for (const category of PRODUCT_CATEGORIES) {
          await add(stores[STORES.categories], { id: uid('cat'), ...category, createdAt: toISO() });
        }
      }
    }
  );

  // اكتب الإعدادات الافتراضية الناقصة مرة واحدة فقط
  const current = await loadSettings({ force: true });
  const missing = {};
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (current[key] === undefined) missing[key] = value;
  }
  if (Object.keys(missing).length > 0) await saveSettings(missing);
}

/** هل القاعدة فارغة من بيانات العمل؟ */
export async function isEmptyDatabase() {
  return tx([STORES.products, STORES.inventoryMovements], 'readonly', async (stores) => {
    const products = await getAll(stores[STORES.products], null, 1);
    const movements = await getAll(stores[STORES.inventoryMovements], null, 1);
    return products.length === 0 && movements.length === 0;
  });
}

/**
 * بيانات تجريبية اختيارية. تُستدعى بطلب المستخدم فقط.
 * تنشئ أصنافاً وتجاراً ومصانع ومصروفات وشحنات وحركات مخزون موزّعة على آخر أسبوع.
 */
export async function seedDemoData() {
  const categories = await tx(STORES.categories, 'readonly', (stores) => getAll(stores[STORES.categories]));
  const categoryByName = new Map(categories.map((category) => [category.name, category]));

  const expenseCategories = await tx(STORES.expenseCategories, 'readonly', (stores) =>
    getAll(stores[STORES.expenseCategories]));

  const settings = await loadSettings();
  const stamp = toISO();

  /* ---------------------------- المنتجات ---------------------------- */
  const BOXES = { 'SKU-1001': 12, 'SKU-1002': 12, 'SKU-1003': 12, 'SKU-1004': 10, 'SKU-1005': 24, 'SKU-1006': 20, 'SKU-1007': 10, 'SKU-1008': 24, 'SKU-1013': 6 };

  const products = DEMO_PRODUCTS.map(([sku, name, categoryName, unit, costMinor, priceMinor, quantity, lowStockThreshold]) => ({
    id: uid('prd'),
    sku,
    code: sku,
    codeLower: String(sku).toLowerCase(),
    barcode: undefined,
    name,
    nameLower: name.toLowerCase(),
    categoryId: categoryByName.get(categoryName)?.id || categories[0].id,
    unit,
    costMinor,
    priceMinor,
    taxRateBp: settings.defaultTaxRateBp,
    quantity,
    unitsPerBox: BOXES[sku] || null,
    lowStockThreshold,
    description: '',
    image: null,
    isActive: true,
    createdAt: stamp,
    updatedAt: stamp,
  }));

  await tx([STORES.products, STORES.inventoryMovements], 'readwrite', async (stores) => {
    for (const product of products) {
      await add(stores[STORES.products], product);
      if (product.quantity > 0) {
        await add(stores[STORES.inventoryMovements], {
          id: uid('mov'),
          productId: product.id,
          sku: product.sku,
          productName: product.name,
          type: MOVEMENT.INITIAL,
          quantity: product.quantity,
          balanceAfter: product.quantity,
          reason: 'رصيد افتتاحي',
          note: 'بيانات تجريبية',
          refType: 'seed',
          refId: 'seed',
          actor: 'النظام',
          createdAt: stamp,
          dayKey: dayKey(new Date()),
        });
      }
    }
  });

  /* ----------------------------- العملاء ----------------------------- */
  const customers = DEMO_CUSTOMERS.map(([name, phone]) => ({
    id: uid('cus'), name, phone, note: '', isActive: true, createdAt: stamp, updatedAt: stamp,
  }));

  await tx(STORES.customers, 'readwrite', async (stores) => {
    for (const customer of customers) await add(stores[STORES.customers], customer);
  });

  /* ----------------------------- الموردون ----------------------------- */
  const suppliers = DEMO_SUPPLIERS.map(([name, phone]) => ({
    id: uid('sup'), name, phone, note: '', isActive: true, createdAt: stamp, updatedAt: stamp,
  }));

  await tx(STORES.suppliers, 'readwrite', async (stores) => {
    for (const supplier of suppliers) await add(stores[STORES.suppliers], supplier);
  });

  /* ---------------------------- المصروفات ---------------------------- */
  const expenseSamples = [
    ['إيجار', 'إيجار المحل', 240000, 'bank', 0],
    ['رواتب', 'رواتب الموظفين', 150000, 'bank', 0],
    ['مشتريات', 'شراء بضاعة متنوعة', 45025, 'cash', 1],
    ['نقل ومواصلات', 'مصاريف نقل وتوصيل', 12000, 'cash', 2],
    ['مصروفات إدارية', 'مصاريف متنوعة', 4890, 'cash', 3],
    ['كهرباء وماء', 'فاتورة الكهرباء', 32000, 'bank', 4],
  ];

  await tx(STORES.expenses, 'readwrite', async (stores) => {
    for (const [categoryName, title, amountMinor, method, daysAgo] of expenseSamples) {
      const date = addDays(new Date(), -daysAgo);
      const category = expenseCategories.find((c) => c.name === categoryName) || expenseCategories[0];
      await add(stores[STORES.expenses], {
        id: uid('exp'),
        dayKey: dayKey(date),
        categoryId: category.id,
        title,
        amountMinor,
        method,
        reference: '',
        note: '',
        attachment: null,
        createdAt: toISO(date),
        updatedAt: toISO(date),
      });
    }
  });

  /* ------------------------- حركات مخزن تجريبية ------------------------- */
  // شحنتان مستلمتان من مصانع + صرف لتاجر + مرتجع، كلها بحركات حقيقية عبر applyMovement
  const stock = new Map(products.map((product) => [product.id, product.quantity]));
  const today = new Date();
  let movementsCreated = 0;
  let shipmentsCreated = 0;

  const plan = [
    { daysAgo: 6, supplier: suppliers[0], permit: '1001', share: 1, type: MOVEMENT.IN },
    { daysAgo: 3, supplier: suppliers[1], permit: '1042', share: 2, type: MOVEMENT.IN },
  ];

  await tx([STORES.products, STORES.inventoryMovements, STORES.shipments], 'readwrite', async (stores) => {
    for (const entry of plan) {
      const date = addDays(today, -entry.daysAgo);
      const createdAt = toISO(date);
      const ref = uid('sup');
      let units = 0;
      let value = 0;
      let lineCount = 0;

      const slice = products.filter((_, index) => index % entry.share === 0);
      for (const product of slice) {
        const qty = Math.max(1, Math.round((stock.get(product.id) || 0) / entry.share));
        if (qty <= 0) continue;
        const result = await applyMovement(stores, {
          productId: product.id,
          delta: qty,
          type: MOVEMENT.IN,
          reason: 'استلام شحنة من مصنع',
          note: `استلام من ${entry.supplier.name}`,
          refType: 'sup',
          refId: ref,
          supplierId: entry.supplier.id,
          supplierName: entry.supplier.name,
          partyType: 'factory',
          shipmentRef: ref,
          shipmentDate: dayKey(date),
          shipmentPermit: entry.permit,
          enteredQty: qty,
          enteredUnit: 'piece',
          unitsPerBox: product.unitsPerBox ?? null,
          unitPriceAtMovement: product.costMinor || 0,
        });
        await put(stores[STORES.inventoryMovements], { ...result.movement, createdAt, dayKey: dayKey(date) });
        units += qty;
        value += qty * (product.costMinor || 0);
        lineCount += 1;
        movementsCreated += 1;
      }

      await add(stores[STORES.shipments], {
        id: ref, ref,
        supplierId: entry.supplier.id,
        supplierName: entry.supplier.name,
        date: dayKey(date),
        permit: entry.permit,
        note: `استلام من ${entry.supplier.name}`,
        lineCount, units, totalValueMinor: value,
        createdAt, dayKey: dayKey(date),
      });
      shipmentsCreated += 1;
    }

    // صرف لتاجر
    const issuePlan = [
      { daysAgo: 2, customer: customers[0], items: [0, 3, 6] },
      { daysAgo: 1, customer: customers[1], items: [1, 4] },
      { daysAgo: 0, customer: customers[2], items: [2] },
    ];

    for (const entry of issuePlan) {
      const date = addDays(today, -entry.daysAgo);
      const createdAt = toISO(date);
      const ref = uid('iss');
      for (const index of entry.items) {
        const product = products[index % products.length];
        if (!product) continue;
        const result = await applyMovement(stores, {
          productId: product.id,
          delta: -3,
          type: MOVEMENT.OUT,
          reason: 'صرف لتاجر',
          note: `صرف إلى ${entry.customer.name}`,
          refType: 'iss',
          refId: ref,
          customerId: entry.customer.id,
          customerName: entry.customer.name,
          partyType: 'trader',
          enteredQty: 3,
          enteredUnit: 'piece',
          unitsPerBox: product.unitsPerBox ?? null,
          unitPriceAtMovement: product.costMinor || 0,
          allowNegative: true,
        });
        await put(stores[STORES.inventoryMovements], { ...result.movement, createdAt, dayKey: dayKey(date) });
        movementsCreated += 1;
      }
    }

    // مرتجع من تاجر
    {
      const date = addDays(today, -1);
      const createdAt = toISO(date);
      const product = products[0];
      const result = await applyMovement(stores, {
        productId: product.id,
        delta: 2,
        type: MOVEMENT.RETURN,
        reason: 'مرتجع من تاجر',
        note: `مرتجع من ${customers[0].name}`,
        refType: 'ret',
        refId: uid('ret'),
        customerId: customers[0].id,
        customerName: customers[0].name,
        partyType: 'trader',
        enteredQty: 2,
        enteredUnit: 'piece',
        unitsPerBox: product.unitsPerBox ?? null,
        unitPriceAtMovement: product.costMinor || 0,
      });
      await put(stores[STORES.inventoryMovements], { ...result.movement, createdAt, dayKey: dayKey(date) });
      movementsCreated += 1;
    }
  });

  await saveSettings({ seeded: true });

  return {
    products: products.length,
    customers: customers.length,
    suppliers: suppliers.length,
    shipments: shipmentsCreated,
    movements: movementsCreated,
    expenses: expenseSamples.length,
  };
}
