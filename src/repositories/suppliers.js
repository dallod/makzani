/** مستودع الموردين — جهة التوريد الدائمة (لا تُحذف إن ارتبطت بحركة). */

import { tx, get, getAll, put, add } from '../db/db.js';
import { STORES } from '../db/schema.js';
import { uid } from '../utils/id.js';
import { toISO } from '../utils/dates.js';

export const listSuppliers = () =>
  tx(STORES.suppliers, 'readonly', (stores) => getAll(stores[STORES.suppliers]));

export const getSupplier = (id) =>
  tx(STORES.suppliers, 'readonly', (stores) => get(stores[STORES.suppliers], id));

export async function createSupplier(value) {
  const record = { id: uid('sup'), ...value, createdAt: toISO(), updatedAt: toISO() };
  await tx(STORES.suppliers, 'readwrite', (stores) => add(stores[STORES.suppliers], record));
  return record;
}

export async function updateSupplier(id, patch) {
  return tx(STORES.suppliers, 'readwrite', async (stores) => {
    const store = stores[STORES.suppliers];
    const existing = await get(store, id);
    if (!existing) throw new Error('المورد غير موجود');
    const record = { ...existing, ...patch, id, updatedAt: toISO() };
    await put(store, record);
    return record;
  });
}
