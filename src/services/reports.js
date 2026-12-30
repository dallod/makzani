/** تقارير المخزن — لا بيع ولا فواتير: حركة، قيمة، راكد، وتنبيهات. */

import { listProducts, stockStatus, STOCK_STATUS } from '../repositories/products.js';
import { listMovements, MOVEMENT, MOVEMENT_LABEL } from '../repositories/inventory.js';
import { dayKey, addDays } from '../utils/dates.js';

const MOVEMENT_TYPES = [MOVEMENT.IN, MOVEMENT.OUT, MOVEMENT.RETURN, MOVEMENT.COUNT, MOVEMENT.DAMAGE];

/** حركة الأصناف: كل الحركات بفلاتر تاريخ/نوع/جهة/صنف */
export async function movementsReport({ fromKey = '', toKey = '', type = 'all', partyId = '', productId = '' } = {}) {
  const movements = (await listMovements(5000))
    .filter((movement) => {
      const key = movement.dayKey || dayKey(new Date(movement.createdAt));
      if (fromKey && key < fromKey) return false;
      if (toKey && key > toKey) return false;
      if (type !== 'all' && movement.type !== type) return false;
      if (partyId && movement.partyId !== partyId && movement.customerId !== partyId && movement.supplierId !== partyId) return false;
      if (productId && movement.productId !== productId) return false;
      return true;
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const totals = movements.reduce((acc, movement) => {
    const units = Math.abs(movement.quantity || 0);
    if (movement.type === MOVEMENT.IN) acc.inUnits += units;
    else if (movement.type === MOVEMENT.OUT) acc.outUnits += units;
    else if (movement.type === MOVEMENT.RETURN) acc.returnUnits += units;
    acc.valueMinor += Math.abs(movement.lineValueMinor || 0);
    return acc;
  }, { inUnits: 0, outUnits: 0, returnUnits: 0, valueMinor: 0 });

  return { movements, totals, types: MOVEMENT_TYPES };
}

/** قيمة المخزون: الكمية × سعر الصنف، وإجمالي */
export async function stockValueReport() {
  const products = (await listProducts()).filter((product) => product.isActive !== false);
  const rows = products
    .map((product) => ({
      product,
      quantity: product.quantity || 0,
      unitPriceMinor: product.costMinor || 0,
      valueMinor: (product.quantity || 0) * (product.costMinor || 0),
    }))
    .sort((a, b) => b.valueMinor - a.valueMinor);
  const totalMinor = rows.reduce((sum, row) => sum + row.valueMinor, 0);
  const totalUnits = rows.reduce((sum, row) => sum + row.quantity, 0);
  return { rows, totalMinor, totalUnits, count: rows.length };
}

/** أصناف مش بتتحرك: مفيش عليها أي حركة من X يوم */
export async function idleProductsReport({ days = 30 } = {}) {
  const [products, movements] = await Promise.all([listProducts(), listMovements(5000)]);
  const since = dayKey(addDays(new Date(), -Math.max(1, days)));
  const lastByProduct = new Map();
  for (const movement of movements) {
    const key = movement.dayKey || dayKey(new Date(movement.createdAt));
    const current = lastByProduct.get(movement.productId);
    if (!current || key > current) lastByProduct.set(movement.productId, key);
  }

  const rows = products
    .filter((product) => product.isActive !== false)
    .map((product) => ({ product, lastKey: lastByProduct.get(product.id) || '' }))
    .filter((row) => !row.lastKey || row.lastKey < since)
    .sort((a, b) => String(a.lastKey).localeCompare(String(b.lastKey)));

  return { rows, days, since };
}

/** مخزون منخفض / غير متوفر */
export async function stockAlertsReport() {
  const products = (await listProducts()).filter((product) => product.isActive !== false);
  const low = [];
  const out = [];
  for (const product of products) {
    const status = stockStatus(product);
    if (status === STOCK_STATUS.OUT) out.push(product);
    else if (status === STOCK_STATUS.LOW) low.push(product);
  }
  const byQuantity = (a, b) => (a.quantity || 0) - (b.quantity || 0);
  return { low: low.sort(byQuantity), out: out.sort(byQuantity) };
}

export { MOVEMENT_LABEL, MOVEMENT };
