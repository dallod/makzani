/**
 * وحدات القياس — القطعة هي الوحدة الأساسية دائماً، والصندوق وحدة عرض وإدخال.
 * كل كمية تُخزَّن في الدفتر بالقطع؛ الصندوق يُحوَّل عند الإدخال ويُعرض للقراءة فقط.
 */

export const PIECE = 'piece';
export const BOX = 'box';

export const UNIT_LABEL = { piece: 'قطعة', box: 'صندوق' };

/** جمع الوحدات: ١ علبة / ٢ علبة / ٣–١٠ علب / ١١+ علبة */
const UNIT_PLURAL = {
  'علبة': 'علب',
  'عبوة': 'عبوات',
  'كيس': 'أكياس',
  'حزمة': 'حزم',
  'قطعة': 'قطع',
  'رول': 'رول',
  'كجم': 'كجم',
  'لتر': 'لتر',
};

export function unitWord(count, unit = 'قطعة') {
  const n = Math.abs(Number(count) || 0);
  const plural = UNIT_PLURAL[unit] || unit;
  if (n === 1 || n === 2) return unit;
  if (n >= 3 && n <= 10) return plural;
  return unit;
}

/** جمع الصندوق: ١ صندوق / ٢ صندوق / ٣–١٠ صناديق / ١١+ صندوق */
export function boxWord(count) {
  const n = Math.abs(Number(count) || 0);
  if (n >= 3 && n <= 10) return 'صناديق';
  return 'صندوق';
}

/** يتحقق أن الصنف له صندوق صالح */
export const hasBox = (product) => Number.isInteger(product?.unitsPerBox) && product.unitsPerBox > 1;

/** يحوّل كمية مُدخلة إلى القطع */
export function toBase(enteredQty, unit, product) {
  if (unit === BOX && hasBox(product)) return enteredQty * product.unitsPerBox;
  return enteredQty;
}

/** يعرض كمية بالقطع بصيغة «صندوق + قطع» عند الحاجة */
export function formatBase(qtyBase, product) {
  const unit = product?.unit || 'قطعة';
  if (!hasBox(product)) return `${qtyBase} ${unitWord(qtyBase, unit)}`;
  const boxes = Math.trunc(qtyBase / product.unitsPerBox);
  const rest = qtyBase - boxes * product.unitsPerBox;
  if (rest === 0) return `${boxes} ${boxWord(boxes)}`;
  if (boxes === 0) return `${rest} ${unitWord(rest, unit)}`;
  return `${boxes} ${boxWord(boxes)} + ${rest} ${unitWord(rest, unit)}`;
}

/** المكافئ بالصندوق فقط: «= 2 صندوق» أو '' إن لم يكن هناك صندوق */
export function boxHint(qtyBase, product) {
  if (!hasBox(product)) return '';
  const boxes = Math.trunc(qtyBase / product.unitsPerBox);
  const rest = qtyBase - boxes * product.unitsPerBox;
  if (boxes === 0) return `أقل من صندوق (${product.unitsPerBox} ${product.unit || 'قطعة'})`;
  return rest === 0 ? `= ${boxes} ${boxWord(boxes)}` : `= ${boxes} ${boxWord(boxes)} و${rest} ${unitWord(rest, product.unit || 'قطعة')}`;
}

/** نص التحويل الفوري أثناء الإدخال: «٢ صندوق = ٤٨ قطعة» */
export function conversionText(enteredQty, unit, product) {
  if (unit !== BOX || !hasBox(product)) return '';
  const pieces = enteredQty * product.unitsPerBox;
  return `${enteredQty} ${boxWord(enteredQty)} = ${pieces} ${unitWord(pieces, product.unit || 'قطعة')}`;
}
