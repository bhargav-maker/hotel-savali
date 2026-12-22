import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  calculateBillTotals,
  type BillRecord,
  type BillStatus,
  type BillWithPayments,
  type CategoryRecord,
  type CategoryWithItems,
  type GpsMode,
  type MenuItemRecord,
  type OrderItemRecord,
  type OrderRecord,
  type OrderStatus,
  type OrderWithItems,
  type PaymentMethod,
  type PaymentRecord,
  type PaymentStatus,
  type PublicRestaurantInfo,
  type QrCodeRecord,
  type QrStatus,
  type RestaurantInfo,
  type SessionRecord,
  type SessionStatus,
  type TableRecord,
  type TableWithActiveQr,
  type VerificationMethod,
  type WaiterRequestRecord,
  type WaiterRequestStatus,
  type WaiterRequestType,
} from '@savali/shared';
import { decryptText } from '../utils/crypto.js';

export interface RestaurantRow {
  id: string;
  name_mr: string;
  name_en: string;
  tagline_mr: string;
  tagline_en: string;
  address: string;
  plus_code: string;
  phone: string;
  opening_hours: string;
  rating: number;
  review_count: number;
  price_range: string;
  latitude: number;
  longitude: number;
  geofence_radius_meters: number;
  gps_mode: string;
  gst_percent: number;
  upi_id: string;
  upi_name: string;
  upi_qr_image_url: string;
  turnstile_enabled: number;
  about_mr: string;
  about_en: string;
  updated_at: string;
}

export interface TableRow {
  id: string;
  restaurant_id: string;
  table_code: string;
  table_number: number;
  label: string;
  capacity: number;
  waiter_pin: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface QrCodeRow {
  id: string;
  table_id: string;
  token_hash: string;
  token_ciphertext: string;
  version: number;
  status: string;
  created_at: string;
  revoked_at: string | null;
}

export interface SessionRow {
  id: string;
  restaurant_id: string;
  table_id: string;
  qr_code_id: string;
  verification_method: string;
  verified_lat: number | null;
  verified_lng: number | null;
  accuracy_meters: number | null;
  distance_meters: number | null;
  status: string;
  created_at: string;
  expires_at: string;
}

export interface CategoryRow {
  id: string;
  restaurant_id: string;
  name_mr: string;
  name_en: string;
  description_mr: string;
  description_en: string;
  sort_order: number;
  is_active: number;
  is_deleted: number;
  created_at: string;
  updated_at: string;
}

export interface MenuItemRow {
  id: string;
  category_id: string;
  name_mr: string;
  name_en: string;
  description_mr: string;
  description_en: string;
  price: number;
  image_url: string;
  model_glb_url: string;
  is_veg: number;
  is_available: number;
  needs_price_review: number;
  sort_order: number;
  is_deleted: number;
  created_at: string;
  updated_at: string;
}

export interface OrderRow {
  id: string;
  order_number: string;
  restaurant_id: string;
  table_id: string;
  session_id: string;
  idempotency_key: string | null;
  status: string;
  notes: string;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  created_at: string;
  updated_at: string;
  served_at: string | null;
  table_code?: string;
  table_label?: string;
  table_number?: number;
}

export interface OrderItemRow {
  id: string;
  order_id: string;
  menu_item_id: string;
  item_name_mr: string;
  item_name_en: string;
  category_name_mr: string;
  category_name_en: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  notes: string;
  created_at: string;
}

export interface WaiterRequestRow {
  id: string;
  table_id: string;
  session_id: string;
  type: string;
  note: string;
  status: string;
  handled_by: string | null;
  created_at: string;
  handled_at: string | null;
  table_code?: string;
  table_label?: string;
  table_number?: number;
}

export interface BillRow {
  id: string;
  bill_number: string;
  table_id: string;
  session_id: string;
  subtotal: number;
  tax_percent: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  status: string;
  created_at: string;
  updated_at: string;
  table_code?: string;
  table_label?: string;
  table_number?: number;
}

export interface PaymentRow {
  id: string;
  bill_id: string;
  session_id: string;
  table_id: string;
  method: string;
  status: string;
  amount: number;
  received_amount: number | null;
  change_returned: number;
  utr_reference: string;
  confirmed_by: string | null;
  note: string;
  created_at: string;
  updated_at: string;
  confirmed_at: string | null;
}

export function mapRestaurant(row: RestaurantRow): RestaurantInfo {
  return {
    id: row.id,
    nameMr: row.name_mr,
    nameEn: row.name_en,
    taglineMr: row.tagline_mr ?? '',
    taglineEn: row.tagline_en ?? '',
    address: row.address,
    plusCode: row.plus_code ?? '',
    phone: row.phone,
    openingHours: row.opening_hours,
    rating: row.rating,
    reviewCount: row.review_count,
    priceRange: row.price_range,
    latitude: row.latitude,
    longitude: row.longitude,
    geofenceRadiusMeters: row.geofence_radius_meters,
    gpsMode: row.gps_mode as GpsMode,
    gstPercent: row.gst_percent,
    upiId: row.upi_id ?? '',
    upiName: row.upi_name ?? 'Hotel Savali Pure Veg',
    upiQrImageUrl: row.upi_qr_image_url ?? '',
    turnstileEnabled: row.turnstile_enabled === 1,
    aboutMr: row.about_mr ?? '',
    aboutEn: row.about_en ?? '',
    updatedAt: row.updated_at,
  };
}

export function mapPublicRestaurant(
  row: RestaurantRow,
  extras: { turnstileSiteKey: string; googleOauthEnabled: boolean },
): PublicRestaurantInfo {
  const full = mapRestaurant(row);
  return {
    id: full.id,
    nameMr: full.nameMr,
    nameEn: full.nameEn,
    taglineMr: full.taglineMr,
    taglineEn: full.taglineEn,
    address: full.address,
    plusCode: full.plusCode,
    phone: full.phone,
    openingHours: full.openingHours,
    rating: full.rating,
    reviewCount: full.reviewCount,
    priceRange: full.priceRange,
    latitude: full.latitude,
    longitude: full.longitude,
    geofenceRadiusMeters: full.geofenceRadiusMeters,
    gpsMode: full.gpsMode,
    gstPercent: full.gstPercent,
    aboutMr: full.aboutMr,
    aboutEn: full.aboutEn,
    turnstileEnabled: full.turnstileEnabled,
    turnstileSiteKey: extras.turnstileSiteKey,
    googleOauthEnabled: extras.googleOauthEnabled,
    upiConfigured: Boolean(full.upiId.trim() || full.upiQrImageUrl.trim()),
  };
}

export function mapTable(row: TableRow): TableRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tableCode: row.table_code,
    tableNumber: row.table_number,
    label: row.label,
    capacity: row.capacity,
    waiterPin: row.waiter_pin,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapQrCode(row: QrCodeRow): QrCodeRecord {
  return {
    id: row.id,
    tableId: row.table_id,
    version: row.version,
    status: row.status as QrStatus,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
  };
}

export function mapSession(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tableId: row.table_id,
    qrCodeId: row.qr_code_id,
    verificationMethod: row.verification_method as VerificationMethod,
    verifiedLat: row.verified_lat,
    verifiedLng: row.verified_lng,
    accuracyMeters: row.accuracy_meters,
    distanceMeters: row.distance_meters,
    status: row.status as SessionStatus,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

export function mapCategory(row: CategoryRow): CategoryRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    nameMr: row.name_mr,
    nameEn: row.name_en,
    descriptionMr: row.description_mr ?? '',
    descriptionEn: row.description_en ?? '',
    sortOrder: row.sort_order,
    isActive: row.is_active === 1,
    isDeleted: row.is_deleted === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapMenuItem(row: MenuItemRow): MenuItemRecord {
  return {
    id: row.id,
    categoryId: row.category_id,
    nameMr: row.name_mr,
    nameEn: row.name_en,
    descriptionMr: row.description_mr ?? '',
    descriptionEn: row.description_en ?? '',
    price: row.price,
    imageUrl: row.image_url ?? '',
    modelGlbUrl: row.model_glb_url ?? '',
    isVeg: row.is_veg === 1,
    isAvailable: row.is_available === 1,
    needsPriceReview: row.needs_price_review === 1,
    sortOrder: row.sort_order,
    isDeleted: row.is_deleted === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapOrderItem(row: OrderItemRow): OrderItemRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    menuItemId: row.menu_item_id,
    itemNameMr: row.item_name_mr,
    itemNameEn: row.item_name_en,
    categoryNameMr: row.category_name_mr,
    categoryNameEn: row.category_name_en,
    unitPrice: row.unit_price,
    quantity: row.quantity,
    lineTotal: row.line_total,
    notes: row.notes ?? '',
    createdAt: row.created_at,
  };
}

export function mapWaiterRequest(row: WaiterRequestRow): WaiterRequestRecord {
  return {
    id: row.id,
    tableId: row.table_id,
    tableCode: row.table_code,
    tableLabel: row.table_label,
    tableNumber: row.table_number,
    sessionId: row.session_id,
    type: row.type as WaiterRequestType,
    note: row.note ?? '',
    status: row.status as WaiterRequestStatus,
    handledBy: row.handled_by,
    createdAt: row.created_at,
    handledAt: row.handled_at,
  };
}

export function mapBill(row: BillRow): BillRecord {
  return {
    id: row.id,
    billNumber: row.bill_number,
    tableId: row.table_id,
    sessionId: row.session_id,
    subtotal: row.subtotal,
    taxPercent: row.tax_percent,
    taxAmount: row.tax_amount,
    discountAmount: row.discount_amount,
    totalAmount: row.total_amount,
    status: row.status as BillStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapPayment(row: PaymentRow): PaymentRecord {
  return {
    id: row.id,
    billId: row.bill_id,
    sessionId: row.session_id,
    tableId: row.table_id,
    method: row.method as PaymentMethod,
    status: row.status as PaymentStatus,
    amount: row.amount,
    receivedAmount: row.received_amount,
    changeReturned: row.change_returned ?? 0,
    utrReference: row.utr_reference ?? '',
    confirmedBy: row.confirmed_by,
    note: row.note ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    confirmedAt: row.confirmed_at,
  };
}

export function getRestaurantRow(db: DatabaseSync): RestaurantRow {
  const row = db
    .prepare(`SELECT * FROM restaurants WHERE id = 'savali-main' LIMIT 1`)
    .get() as RestaurantRow | undefined;
  if (!row) {
    throw new Error('Restaurant record savali-main not found');
  }
  return row;
}

export function getMenuCategoriesWithItems(
  db: DatabaseSync,
  includeUnavailableAndInactive: boolean,
): CategoryWithItems[] {
  const catSql = includeUnavailableAndInactive
    ? `SELECT * FROM menu_categories WHERE is_deleted = 0 ORDER BY sort_order ASC, created_at ASC`
    : `SELECT * FROM menu_categories WHERE is_deleted = 0 AND is_active = 1 ORDER BY sort_order ASC, created_at ASC`;
  const itemSql = includeUnavailableAndInactive
    ? `SELECT * FROM menu_items WHERE is_deleted = 0 ORDER BY sort_order ASC, created_at ASC`
    : `SELECT * FROM menu_items WHERE is_deleted = 0 AND is_available = 1 ORDER BY sort_order ASC, created_at ASC`;

  const catRows = db.prepare(catSql).all() as unknown as CategoryRow[];
  const itemRows = db.prepare(itemSql).all() as unknown as MenuItemRow[];

  const itemsByCategory = new Map<string, MenuItemRecord[]>();
  for (const row of itemRows) {
    const list = itemsByCategory.get(row.category_id) ?? [];
    list.push(mapMenuItem(row));
    itemsByCategory.set(row.category_id, list);
  }

  return catRows.map((row) => ({
    ...mapCategory(row),
    items: itemsByCategory.get(row.id) ?? [],
  }));
}

export function hydrateOrders(db: DatabaseSync, orderRows: OrderRow[]): OrderWithItems[] {
  if (orderRows.length === 0) return [];

  const orderIds = orderRows.map((o) => o.id);
  const placeholders = orderIds.map(() => '?').join(', ');
  const itemRows = db
    .prepare(
      `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY created_at ASC, rowid ASC`,
    )
    .all(...orderIds) as unknown as OrderItemRow[];

  const itemsByOrder = new Map<string, OrderItemRecord[]>();
  for (const row of itemRows) {
    const list = itemsByOrder.get(row.order_id) ?? [];
    list.push(mapOrderItem(row));
    itemsByOrder.set(row.order_id, list);
  }

  return orderRows.map((row) => ({
    id: row.id,
    orderNumber: row.order_number,
    restaurantId: row.restaurant_id,
    tableId: row.table_id,
    sessionId: row.session_id,
    idempotencyKey: row.idempotency_key,
    status: row.status as OrderStatus,
    notes: row.notes ?? '',
    subtotal: row.subtotal,
    taxAmount: row.tax_amount,
    totalAmount: row.total_amount,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    servedAt: row.served_at,
    tableCode: row.table_code ?? '',
    tableLabel: row.table_label ?? '',
    tableNumber: row.table_number ?? 0,
    items: itemsByOrder.get(row.id) ?? [],
  }));
}

export function getOrderWithItemsById(
  db: DatabaseSync,
  orderId: string,
): OrderWithItems | null {
  const row = db
    .prepare(
      `SELECT o.*, t.table_code, t.label AS table_label, t.table_number
       FROM orders o
       JOIN tables t ON t.id = o.table_id
       WHERE o.id = ?
       LIMIT 1`,
    )
    .get(orderId) as unknown as OrderRow | undefined;

  if (!row) return null;
  return hydrateOrders(db, [row])[0] ?? null;
}

export function buildScanUrl(frontendUrl: string, rawToken: string): string {
  const base = frontendUrl.replace(/\/+$/, '');
  return `${base}/t/${encodeURIComponent(rawToken)}`;
}

export function getTablesWithActiveQr(
  db: DatabaseSync,
  qrSigningSecret: string,
  frontendUrl: string,
): TableWithActiveQr[] {
  const tableRows = db
    .prepare(`SELECT * FROM tables ORDER BY table_number ASC`)
    .all() as unknown as TableRow[];
  const qrRows = db
    .prepare(`SELECT * FROM qr_codes WHERE status = 'active'`)
    .all() as unknown as QrCodeRow[];

  const qrByTable = new Map<string, QrCodeRow>();
  for (const qr of qrRows) {
    qrByTable.set(qr.table_id, qr);
  }

  return tableRows.map((tableRow) => {
    const qr = qrByTable.get(tableRow.id) ?? null;
    let scanUrl: string | null = null;
    if (qr) {
      try {
        const rawToken = decryptText(qr.token_ciphertext, qrSigningSecret);
        scanUrl = buildScanUrl(frontendUrl, rawToken);
      } catch {
        scanUrl = null;
      }
    }
    return {
      ...mapTable(tableRow),
      activeQr: qr ? mapQrCode(qr) : null,
      scanUrl,
    };
  });
}

export function nextOrderNumber(db: DatabaseSync): string {
  const now = new Date();
  const datePart = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`;
  const prefix = `SAV-${datePart}-`;
  const row = db
    .prepare(`SELECT COUNT(*) AS cnt FROM orders WHERE order_number LIKE ?`)
    .get(`${prefix}%`) as { cnt: number };
  let seq = (row?.cnt ?? 0) + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = db
      .prepare(`SELECT 1 FROM orders WHERE order_number = ? LIMIT 1`)
      .get(candidate);
    if (!exists) return candidate;
    seq++;
  }
}

export function nextBillNumber(db: DatabaseSync): string {
  const now = new Date();
  const datePart = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`;
  const prefix = `BILL-${datePart}-`;
  const row = db
    .prepare(`SELECT COUNT(*) AS cnt FROM bills WHERE bill_number LIKE ?`)
    .get(`${prefix}%`) as { cnt: number };
  let seq = (row?.cnt ?? 0) + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = db
      .prepare(`SELECT 1 FROM bills WHERE bill_number = ? LIMIT 1`)
      .get(candidate);
    if (!exists) return candidate;
    seq++;
  }
}

export function recalculateSessionBill(
  db: DatabaseSync,
  sessionId: string,
  tableId: string,
  gstPercent: number,
): BillRecord {
  const now = new Date().toISOString();
  let billRow = db
    .prepare(`SELECT * FROM bills WHERE session_id = ? LIMIT 1`)
    .get(sessionId) as unknown as BillRow | undefined;

  if (!billRow) {
    const id = crypto.randomUUID();
    const billNumber = nextBillNumber(db);
    db.prepare(
      `INSERT INTO bills (
        id, bill_number, table_id, session_id, subtotal, tax_percent,
        tax_amount, discount_amount, total_amount, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 0, ?, 0, 0, 0, 'open', ?, ?)`,
    ).run(id, billNumber, tableId, sessionId, gstPercent, now, now);

    billRow = db
      .prepare(`SELECT * FROM bills WHERE id = ? LIMIT 1`)
      .get(id) as unknown as BillRow;
  }

  if (billRow.status === 'settled' || billRow.status === 'void') {
    return mapBill(billRow);
  }

  const sumRow = db
    .prepare(
      `SELECT COALESCE(SUM(subtotal), 0) AS total_subtotal
       FROM orders
       WHERE session_id = ? AND status NOT IN ('rejected', 'cancelled')`,
    )
    .get(sessionId) as { total_subtotal: number };

  const totals = calculateBillTotals(
    sumRow?.total_subtotal ?? 0,
    gstPercent,
    billRow.discount_amount,
  );

  db.prepare(
    `UPDATE bills
     SET subtotal = ?, tax_percent = ?, tax_amount = ?, discount_amount = ?, total_amount = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    totals.subtotal,
    gstPercent,
    totals.taxAmount,
    totals.discountAmount,
    totals.totalAmount,
    now,
    billRow.id,
  );

  // Supersede any pending/cash_pending payments whose amount no longer matches the updated bill total
  db.prepare(
    `UPDATE payments
     SET status = 'failed', note = 'Superseded by updated bill total', updated_at = ?
     WHERE bill_id = ? AND status IN ('pending', 'cash_pending') AND ABS(amount - ?) > 0.01`,
  ).run(now, billRow.id, totals.totalAmount);

  const updated = db
    .prepare(`SELECT * FROM bills WHERE id = ? LIMIT 1`)
    .get(billRow.id) as unknown as BillRow;
  return mapBill(updated);
}

export function getBillsWithPayments(
  db: DatabaseSync,
  statusFilter?: string,
): BillWithPayments[] {
  const billSql = statusFilter
    ? `SELECT b.*, t.table_code, t.label AS table_label, t.table_number
       FROM bills b
       JOIN tables t ON t.id = b.table_id
       WHERE b.status = ?
       ORDER BY b.updated_at DESC`
    : `SELECT b.*, t.table_code, t.label AS table_label, t.table_number
       FROM bills b
       JOIN tables t ON t.id = b.table_id
       ORDER BY b.updated_at DESC`;

  const billRows = (
    statusFilter ? db.prepare(billSql).all(statusFilter) : db.prepare(billSql).all()
  ) as unknown as BillRow[];

  if (billRows.length === 0) return [];

  const billIds = billRows.map((b) => b.id);
  const placeholders = billIds.map(() => '?').join(', ');
  const paymentRows = db
    .prepare(
      `SELECT * FROM payments WHERE bill_id IN (${placeholders}) ORDER BY created_at DESC`,
    )
    .all(...billIds) as unknown as PaymentRow[];

  const paymentsByBill = new Map<string, PaymentRecord[]>();
  for (const row of paymentRows) {
    const list = paymentsByBill.get(row.bill_id) ?? [];
    list.push(mapPayment(row));
    paymentsByBill.set(row.bill_id, list);
  }

  return billRows.map((row) => ({
    ...mapBill(row),
    tableCode: row.table_code ?? '',
    tableLabel: row.table_label ?? '',
    tableNumber: row.table_number ?? 0,
    payments: paymentsByBill.get(row.id) ?? [],
  }));
}

export function writeAuditLog(
  db: DatabaseSync,
  entry: {
    actorRole: string;
    actorId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    details?: Record<string, unknown>;
  },
): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_role, actor_id, action, entity_type, entity_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    entry.actorRole,
    entry.actorId ?? null,
    entry.action,
    entry.entityType,
    entry.entityId ?? null,
    entry.details ? JSON.stringify(entry.details) : null,
    new Date().toISOString(),
  );
}
