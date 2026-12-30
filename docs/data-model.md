# نموذج البيانات

قاعدة البيانات: **IndexedDB** باسم `sales-system` (الاسم تاريخي من المشروع الأصلي؛ المحتوى مخزن توريدات)، الإصدار الحالي **5**.
التعريف والترقيات في [`src/db/schema.js`](../src/db/schema.js).

## مبادئ عامة

1. **المال بوحدات صغرى صحيحة.** كل حقل ينتهي بـ `Minor` عدد صحيح من القروش. لا كسور عشرية في التخزين ولا في الحساب.
2. **الكميات بالقطع دائماً.** الوحدة الأساسية قطعة؛ الصندوق مجرد طريقة إدخال وعرض (`unitsPerBox`).
3. **المعرّفات نصية مستقرة** من `uid()` ببادئة نوعية (`prd_`, `mov_`, `cus_`, `sup_`, `shp_`…) حتى تبقى صالحة بعد الاستعادة.
4. **التواريخ مزدوجة**: `createdAt` ISO للترتيب، و`dayKey` (`YYYY-MM-DD` بالتوقيت المحلي) للتقارير.
5. **اللقطات التاريخية**: الحركة تخزّن نسخة من الكود والسعر والوحدة وقت حدوثها، فتعديل الصنف لا يغيّر كشفاً قديماً.

## المتاجر

| المتجر | الغرض | الفهارس |
|---|---|---|
| `products` | الأصناف | `codeLower` (فريد)، `sku` (فريد)، `barcode` (فريد)، `categoryId`، `nameLower` |
| `categories` | التصنيفات | `name` (فريد)، `sortOrder` |
| `customers` | التجار | `name`، `phone` |
| `suppliers` | المصانع | `name` |
| `shipments` | هيدر استلام الشحنة | `ref` (فريد)، `supplierId` |
| `inventoryMovements` | دفتر الحركات (المصدر الوحيد للكميات) | `productId`، `customerId`، `shipmentRef`، `type`، `dayKey` |
| `expenses` / `expenseCategories` | المصروفات | `dayKey`، `categoryId` |
| `adjustmentReasons` | أسباب التسوية | `name` (فريد) |
| `settings` | الإعدادات (مفتاح/قيمة) | — |
| `backupRecords` | سجل النسخ المحلية | `createdAt` |

> المتاجر `sales` / `saleItems` / `payments` / `suspendedSales` كانت في الأصل وحُذفت في الترقية **5** مع كل ما يتعلق بالبيع.

## `products`

| الحقل | النوع | ملاحظات |
|---|---|---|
| `id` | string | مفتاح رئيسي |
| `code` | string | **الكود اللي بيكتبه المستخدم** — يظهر في كل الشاشات |
| `codeLower` | string | **فهرس فريد** — المقارنة مش حسّاسة لحالة الحروف |
| `sku` | string | نسخة مطابقة للكود (توافق مع البيانات القديمة `SKU-xxxx`) |
| `name` / `nameLower` | string | الاسم ونسخته الصغيرة للبحث |
| `barcode` | string \| undefined | فهرس فريد؛ يُترك `undefined` إن لم يوجد |
| `categoryId` | string | مطلوب |
| `unit` | string | اسم الوحدة: قطعة/علبة/كيس… (افتراضي «قطعة») |
| `unitsPerBox` | number \| null | عدد القطع في الصندوق (اختياري، ≥ 2) |
| `costMinor` | number | **سعر الصنف الواحد** — هو المستخدم في قيمة الشحنة وقيمة المخزون |
| `priceMinor` | number | يبقى في المخطط للتوافق؛ يُخزَّن مساوياً لـ`costMinor` |
| `taxRateBp` | number | للتوافق فقط — لا حساب ضريبة في التطبيق (يُخزَّن 0) |
| `quantity` | number | **لا يُكتب إلا عبر `applyMovement`** |
| `lowStockThreshold` | number | حد التنبيه |
| `isActive` | boolean | إيقاف بدل الحذف |

## `inventoryMovements` — دفتر الحركات

كل تغيير في كمية أي صنف يمر من `applyMovement` في `src/repositories/inventory.js`، ويكتب الصنف والحركة في نفس المعاملة. لا مسار آخر يكتب `quantity`.

| الحقل | النوع | ملاحظات |
|---|---|---|
| `id` | string | `mov_…` |
| `productId` | string | |
| `productName` | string | لقطة |
| `code` / `codeAtMovement` | string | لقطة كود الصنف وقت الحركة |
| `type` | `in` \| `out` \| `return` \| `count` \| `damage` \| `initial` | |
| `quantity` | number | موقّعة: موجب داخل، سالب خارج |
| `qtyBase` | number | الكمية بالقطع |
| `enteredQty` / `enteredUnit` | number / `piece` \| `box` | ما أدخله المستخدم |
| `unitsPerBox` | number \| null | لقطة معامل الصندوق |
| `unitPriceAtMovement` | number \| null | لقطة سعر الصنف |
| `lineValueMinor` | number \| null | `abs(quantity) × unitPriceAtMovement` |
| `balanceAfter` | number | رصيد الصنف بعد الحركة |
| `partyType` | `factory` \| `trader` \| `''` | |
| `partyId` / `partyName` | string | الجهة (تاجر أو مصنع) |
| `customerId` / `customerName` | string | للتاجر (كشف الحساب) |
| `supplierId` / `supplierName` | string | للمصنع |
| `shipmentRef` | string | يجمع حركات الشحنة الواحدة |
| `shipmentDate` / `shipmentPermit` | string | تاريخ الاستلام ورقم الإذن |
| `refType` / `refId` | string | `sup` / `iss` / `ret` / `adjustment` … |
| `createdAt` / `dayKey` | string | |

## `shipments`

| الحقل | النوع |
|---|---|
| `id` / `ref` | string (نفس القيمة، `shp_…`) |
| `supplierId` / `supplierName` | string |
| `date` | `YYYY-MM-DD` |
| `permit` | string — رقم الإذن (اختياري) |
| `lineCount` / `units` / `totalValueMinor` | number |
| `createdAt` / `dayKey` | string |

## الترقيات

| الإصدار | ما أضافه |
|---|---|
| 1 | البنية الأساسية (كانت تشمل متاجر البيع) |
| 2 | أسباب التسوية، فهرس `dayKey`، `nameLower` |
| 3 | `suppliers` |
| 4 | `code` + فهرس `codeLower` فريد، `shipments`، فهرس `shipmentRef`، `customerId` على الحركات |
| 5 | حذف متاجر البيع نهائياً |

كل ترقية دالة واحدة تعمل داخل معاملة `versionchange` ولا تنتظر أي وعد غير مرتبط بـIndexedDB.
