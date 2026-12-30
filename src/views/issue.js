/** صرف لتاجر — خارج من المخزن لصالح تاجر. صفحة مستقلة. */

import { createMoveScreen } from './move-screen.js';
import { listCustomers } from '../repositories/customers.js';
import { MOVEMENT } from '../repositories/inventory.js';

export const render = createMoveScreen({
  partyKind: 'customer',
  loadParties: listCustomers,
  direction: -1,
  movementType: MOVEMENT.OUT,
  reason: 'صرف لتاجر',
  refType: 'iss',
  actionLabel: 'صرف',
  partyLabel: 'التاجر المستلم',
  tone: 'primary',
  recentLabel: 'آخر عمليات الصرف',
  capByParty: false,
  linkCustomer: true,
});
