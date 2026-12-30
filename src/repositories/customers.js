/** مستودع التجار (جهات الصرف والمرتجع). */

import { tx, get, getAll, put, add, del } from '../db/db.js';
import { STORES } from '../db/schema.js';
import { uid } from '../utils/id.js';
import { toISO } from '../utils/dates.js';

export const listCustomers = () =>
  tx(STORES.customers, 'readonly', (stores) => getAll(stores[STORES.customers]))
    .then((rows) => rows.sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')));

export const getCustomer = (id) =>
  tx(STORES.customers, 'readonly', (stores) => get(stores[STORES.customers], id));

export async function createCustomer({ name, phone = '', note = '', isActive = true }) {
  const record = {
    id: uid('cus'),
    name: String(name).trim(),
    nameLower: String(name).trim().toLowerCase(),
    phone: String(phone || '').trim(),
    note: note || '',
    isActive: Boolean(isActive),
    createdAt: toISO(),
    updatedAt: toISO(),
  };
  await tx(STORES.customers, 'readwrite', (stores) => add(stores[STORES.customers], record));
  return record;
}

export async function updateCustomer(id, patch) {
  return tx(STORES.customers, 'readwrite', async (stores) => {
    const store = stores[STORES.customers];
    const existing = await get(store, id);
    if (!existing) throw new Error('التاجر غير موجود');
    const record = { ...existing, ...patch, id, updatedAt: toISO() };
    if (patch.name) record.nameLower = String(patch.name).trim().toLowerCase();
    await put(store, record);
    return record;
  });
}

/** حذف تاجر — يُمنع إن كانت له حركات (حماية كشف الحساب) */
export async function deleteCustomer(id) {
  return tx([STORES.customers, STORES.inventoryMovements], 'readwrite', async (stores) => {
    const movements = await getAll(stores[STORES.inventoryMovements].index('customerId'), id, 1);
    if (movements.length > 0) {
      throw new Error('لا يمكن حذف تاجر له حركات مسجّلة. تقدر توقفه بدل حذفه.');
    }
    await del(stores[STORES.customers], id);
    return true;
  });
}
