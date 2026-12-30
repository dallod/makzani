/** استلام شحنة — داخل إلى المخزن من مصنع. صفحة مستقلة. */

import { createMoveScreen } from './move-screen.js';
import { listSuppliers } from '../repositories/suppliers.js';
import { MOVEMENT } from '../repositories/inventory.js';

export const render = createMoveScreen({
  partyKind: 'supplier',
  loadParties: listSuppliers,
  direction: 1,
  movementType: MOVEMENT.IN,
  reason: 'استلام شحنة من مصنع',
  refType: 'sup',
  actionLabel: 'استلام',
  partyLabel: 'المصنع',
  tone: 'green',
  recentLabel: 'آخر الشحنات المستلمة',
  capByParty: false,
  linkCustomer: false,
  withShipment: true,
});
