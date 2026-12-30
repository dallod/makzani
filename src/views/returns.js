/** مرتجع من تاجر — داخل إلى المخزن، بحد أقصى ما استلمه التاجر فعلاً. صفحة مستقلة. */

import { createMoveScreen } from './move-screen.js';
import { listCustomers } from '../repositories/customers.js';
import { MOVEMENT } from '../repositories/inventory.js';

export const render = createMoveScreen({
  partyKind: 'customer',
  loadParties: listCustomers,
  direction: 1,
  movementType: MOVEMENT.RETURN,
  reason: 'مرتجع من تاجر',
  refType: 'ret',
  actionLabel: 'مرتجع',
  partyLabel: 'التاجر المرجِع',
  tone: 'amber',
  recentLabel: 'آخر عمليات المرتجع',
  capByParty: true,
  linkCustomer: true,
});
