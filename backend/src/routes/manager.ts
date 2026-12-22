import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { Router } from 'express';
import QRCode from 'qrcode';
import {
  billDiscountSchema,
  calculateBillTotals,
  confirmPaymentSchema,
  formatApiError,
  isValidOrderTransition,
  menuCategoryInputSchema,
  menuCategoryUpdateSchema,
  menuItemInputSchema,
  menuItemUpdateSchema,
  reorderCategoriesSchema,
  restaurantSettingsInputSchema,
  round2,
  tableInputSchema,
  tableUpdateSchema,
  updateOrderStatusSchema,
  uploadImageSchema,
  type AnalyticsSummary,
  type OrderStatus,
  type PaymentMethod,
  type QrCardSheetItem,
} from '@savali/shared';
import {
  buildScanUrl,
  getBillsWithPayments,
  getMenuCategoriesWithItems,
  getOrderWithItemsById,
  getRestaurantRow,
  getTablesWithActiveQr,
  hydrateOrders,
  mapBill,
  mapCategory,
  mapMenuItem,
  mapPayment,
  mapQrCode,
  mapRestaurant,
  mapTable,
  mapWaiterRequest,
  recalculateSessionBill,
  writeAuditLog,
  type BillRow,
  type CategoryRow,
  type MenuItemRow,
  type OrderRow,
  type PaymentRow,
  type QrCodeRow,
  type TableRow,
  type WaiterRequestRow,
} from '../db/queries.js';
import { withTransaction } from '../db/connection.js';
import { requireManager, type AppContext } from '../middleware/auth.js';
import { decryptText, encryptText, generateQrToken, hashToken } from '../utils/crypto.js';
import { generateExcelWorkbookBuffer } from '../utils/excelExport.js';
import { getPreferredLanguage } from '../utils/rateLimit.js';

function computeNetRevenueForCondition(
  db: DatabaseSync,
  whereSql: string,
  params: string[],
): number {
  const sessionRows = db
    .prepare(
      `SELECT o.session_id,
              COALESCE(SUM(o.subtotal), 0) AS session_subtotal,
              COALESCE(SUM(o.total_amount), 0) AS session_gross_total,
              b.tax_percent AS bill_tax_percent,
              b.discount_amount AS bill_discount_amount
       FROM orders o
       LEFT JOIN bills b ON b.session_id = o.session_id
       WHERE o.status NOT IN ('rejected', 'cancelled') AND ${whereSql}
       GROUP BY o.session_id`,
    )
    .all(...params) as Array<{
    session_id: string;
    session_subtotal: number;
    session_gross_total: number;
    bill_tax_percent: number | null;
    bill_discount_amount: number | null;
  }>;

  let total = 0;
  for (const row of sessionRows) {
    if (row.bill_tax_percent !== null) {
      const totals = calculateBillTotals(
        row.session_subtotal,
        row.bill_tax_percent,
        Math.min(row.session_subtotal, row.bill_discount_amount ?? 0),
      );
      total = round2(total + totals.totalAmount);
    } else {
      total = round2(total + row.session_gross_total);
    }
  }
  return total;
}

function computeAnalytics(
  ctx: AppContext,
  from?: string,
  to?: string,
): AnalyticsSummary {
  const conditions: string[] = [];
  const params: string[] = [];

  if (from) {
    conditions.push(`o.created_at >= ?`);
    params.push(from.length === 10 ? `${from}T00:00:00.000Z` : from);
  }
  if (to) {
    conditions.push(`o.created_at <= ?`);
    params.push(to.length === 10 ? `${to}T23:59:59.999Z` : to);
  }
  const whereSql = conditions.length > 0 ? conditions.join(' AND ') : '1=1';

  const statusCounts: Record<OrderStatus, number> = {
    new: 0,
    accepted: 0,
    preparing: 0,
    ready: 0,
    served: 0,
    rejected: 0,
    cancelled: 0,
  };

  const statusRows = ctx.db
    .prepare(`SELECT o.status, COUNT(*) AS cnt FROM orders o WHERE ${whereSql} GROUP BY o.status`)
    .all(...params) as Array<{ status: OrderStatus; cnt: number }>;

  for (const row of statusRows) {
    if (row.status in statusCounts) {
      statusCounts[row.status] = row.cnt;
    }
  }

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const todayRevenue = computeNetRevenueForCondition(
    ctx.db,
    `substr(o.created_at, 1, 10) = ?`,
    [todayPrefix],
  );

  const rangeTotals = ctx.db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM orders o
       WHERE o.status NOT IN ('rejected', 'cancelled') AND ${whereSql}`,
    )
    .get(...params) as { cnt: number };

  const orderCount = rangeTotals?.cnt ?? 0;
  const rangeRevenue = computeNetRevenueForCondition(ctx.db, whereSql, params);
  const averageOrderValue = orderCount > 0 ? round2(rangeRevenue / orderCount) : 0;

  const popularItems = ctx.db
    .prepare(
      `SELECT oi.menu_item_id AS menuItemId,
              oi.item_name_mr AS nameMr,
              oi.item_name_en AS nameEn,
              SUM(oi.quantity) AS quantity,
              ROUND(SUM(oi.line_total), 2) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status NOT IN ('rejected', 'cancelled') AND ${whereSql}
       GROUP BY oi.menu_item_id, oi.item_name_mr, oi.item_name_en
       ORDER BY quantity DESC, revenue DESC
       LIMIT 15`,
    )
    .all(...params) as AnalyticsSummary['popularItems'];

  const popularCategories = ctx.db
    .prepare(
      `SELECT oi.category_name_mr AS categoryNameMr,
              oi.category_name_en AS categoryNameEn,
              SUM(oi.quantity) AS quantity,
              ROUND(SUM(oi.line_total), 2) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status NOT IN ('rejected', 'cancelled') AND ${whereSql}
       GROUP BY oi.category_name_mr, oi.category_name_en
       ORDER BY quantity DESC, revenue DESC`,
    )
    .all(...params) as AnalyticsSummary['popularCategories'];

  const hourRows = ctx.db
    .prepare(
      `SELECT CAST(substr(o.created_at, 12, 2) AS INTEGER) AS hour,
              COUNT(*) AS orders,
              ROUND(COALESCE(SUM(o.total_amount), 0), 2) AS revenue
       FROM orders o
       WHERE o.status NOT IN ('rejected', 'cancelled') AND ${whereSql}
       GROUP BY hour
       ORDER BY hour ASC`,
    )
    .all(...params) as Array<{ hour: number; orders: number; revenue: number }>;

  const peakHours: AnalyticsSummary['peakHours'] = hourRows.map((h) => ({
    hour: h.hour,
    label: `${String(h.hour).padStart(2, '0')}:00`,
    orders: h.orders,
    revenue: h.revenue,
  }));

  const tableActivity = ctx.db
    .prepare(
      `SELECT t.id AS tableId,
              t.table_code AS tableCode,
              t.label AS label,
              COUNT(o.id) AS orders,
              ROUND(COALESCE(SUM(o.total_amount), 0), 2) AS revenue
       FROM orders o
       JOIN tables t ON t.id = o.table_id
       WHERE o.status NOT IN ('rejected', 'cancelled') AND ${whereSql}
       GROUP BY t.id, t.table_code, t.label
       ORDER BY revenue DESC, orders DESC`,
    )
    .all(...params) as AnalyticsSummary['tableActivity'];

  const payConditions: string[] = [`p.status IN ('paid', 'cash_confirmed')`];
  const payParams: string[] = [];
  if (from) {
    payConditions.push(`p.created_at >= ?`);
    payParams.push(from.length === 10 ? `${from}T00:00:00.000Z` : from);
  }
  if (to) {
    payConditions.push(`p.created_at <= ?`);
    payParams.push(to.length === 10 ? `${to}T23:59:59.999Z` : to);
  }

  const paymentBreakdown = ctx.db
    .prepare(
      `SELECT p.method AS method,
              COUNT(*) AS count,
              ROUND(COALESCE(SUM(p.amount), 0), 2) AS amount
       FROM payments p
       WHERE ${payConditions.join(' AND ')}
       GROUP BY p.method`,
    )
    .all(...payParams) as Array<{ method: PaymentMethod; count: number; amount: number }>;

  return {
    todayRevenue,
    orderCount,
    averageOrderValue,
    statusCounts,
    popularItems,
    popularCategories,
    peakHours,
    tableActivity,
    paymentBreakdown,
  };
}

function generateUniqueWaiterPin(db: DatabaseSync): string {
  const existing = db
    .prepare(`SELECT waiter_pin FROM tables`)
    .all() as Array<{ waiter_pin: string }>;
  const used = new Set(existing.map((r) => r.waiter_pin));

  for (let i = 0; i < 100; i++) {
    const num = crypto.randomInt(1000, 9999);
    const str = String(num);
    // Avoid sequential/repeating pins like 1111 or 1234
    if (/^(\d)\1{3}$/.test(str)) continue;
    if (used.has(str)) continue;
    return str;
  }
  return String(crypto.randomInt(1000, 9999));
}

export function createManagerRouter(ctx: AppContext): Router {
  const router = Router();
  const managerAuth = requireManager(ctx, false);

  // Analytics & Excel Export
  router.get('/manager/analytics', managerAuth, (req, res) => {
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : undefined;
    res.json(computeAnalytics(ctx, from || undefined, to || undefined));
  });

  router.get('/manager/export/excel', managerAuth, async (req, res) => {
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : undefined;
    const analytics = computeAnalytics(ctx, from || undefined, to || undefined);
    const buffer = await generateExcelWorkbookBuffer(
      ctx.db,
      analytics,
      from || undefined,
      to || undefined,
    );
    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="hotel-savali-export-${dateStamp}.xlsx"`,
    );
    res.send(buffer);
  });

  // Orders
  router.get('/manager/orders', managerAuth, (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const tableId = typeof req.query.tableId === 'string' ? req.query.tableId.trim() : '';

    const conditions: string[] = [];
    const params: string[] = [];
    if (status) {
      conditions.push(`o.status = ?`);
      params.push(status);
    }
    if (tableId) {
      conditions.push(`o.table_id = ?`);
      params.push(tableId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = ctx.db
      .prepare(
        `SELECT o.*, t.table_code, t.label AS table_label, t.table_number
         FROM orders o
         JOIN tables t ON t.id = o.table_id
         ${whereClause}
         ORDER BY o.created_at DESC
         LIMIT 300`,
      )
      .all(...params) as unknown as OrderRow[];

    res.json({ orders: hydrateOrders(ctx.db, rows) });
  });

  router.patch('/manager/orders/:id/status', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = updateOrderStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const orderId = req.params.id;
    const nextStatus = parsed.data.status;
    const existing = ctx.db
      .prepare(`SELECT * FROM orders WHERE id = ? LIMIT 1`)
      .get(orderId) as unknown as OrderRow | undefined;

    if (!existing) {
      res.status(404).json(formatApiError('NOT_FOUND', { entity: 'order' }, lang));
      return;
    }

    const currentStatus = existing.status as OrderStatus;
    if (!isValidOrderTransition(currentStatus, nextStatus)) {
      res
        .status(409)
        .json(
          formatApiError(
            'INVALID_TRANSITION',
            { from: currentStatus, to: nextStatus },
            lang,
          ),
        );
      return;
    }

    const restaurant = getRestaurantRow(ctx.db);
    const now = new Date().toISOString();
    const servedAt = nextStatus === 'served' ? now : existing.served_at;

    const { updatedOrder, updatedBill } = withTransaction(ctx.db, () => {
      ctx.db
        .prepare(
          `UPDATE orders SET status = ?, updated_at = ?, served_at = ? WHERE id = ?`,
        )
        .run(nextStatus, now, servedAt, orderId);

      const bill = recalculateSessionBill(
        ctx.db,
        existing.session_id,
        existing.table_id,
        restaurant.gst_percent,
      );

      writeAuditLog(ctx.db, {
        actorRole: 'manager',
        actorId: req.staffUser!.id,
        action: 'order_status_updated',
        entityType: 'order',
        entityId: orderId,
        details: { from: currentStatus, to: nextStatus },
      });

      return {
        updatedOrder: getOrderWithItemsById(ctx.db, orderId)!,
        updatedBill: bill,
      };
    });

    ctx.sse.broadcastOrderEvent('order:updated', updatedOrder);
    if (nextStatus === 'rejected' || nextStatus === 'cancelled') {
      ctx.sse.broadcastBillUpdated(updatedBill);
    }

    res.json({ order: updatedOrder });
  });

  // Waiter Requests
  router.get('/manager/waiter-requests', managerAuth, (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const rows = (
      status
        ? ctx.db
            .prepare(
              `SELECT wr.*, t.table_code, t.label AS table_label, t.table_number
               FROM waiter_requests wr
               JOIN tables t ON t.id = wr.table_id
               WHERE wr.status = ?
               ORDER BY wr.created_at DESC
               LIMIT 200`,
            )
            .all(status)
        : ctx.db
            .prepare(
              `SELECT wr.*, t.table_code, t.label AS table_label, t.table_number
               FROM waiter_requests wr
               JOIN tables t ON t.id = wr.table_id
               ORDER BY CASE WHEN wr.status = 'pending' THEN 0 ELSE 1 END, wr.created_at DESC
               LIMIT 200`,
            )
            .all()
    ) as unknown as WaiterRequestRow[];

    res.json({ requests: rows.map(mapWaiterRequest) });
  });

  router.patch('/manager/waiter-requests/:id/handle', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const requestId = req.params.id;
    const existing = ctx.db
      .prepare(`SELECT id FROM waiter_requests WHERE id = ? LIMIT 1`)
      .get(requestId) as { id: string } | undefined;

    if (!existing) {
      res
        .status(404)
        .json(formatApiError('NOT_FOUND', { entity: 'waiter_request' }, lang));
      return;
    }

    const now = new Date().toISOString();
    ctx.db
      .prepare(
        `UPDATE waiter_requests
         SET status = 'handled', handled_by = ?, handled_at = ?
         WHERE id = ?`,
      )
      .run(req.staffUser!.id, now, requestId);

    const row = ctx.db
      .prepare(
        `SELECT wr.*, t.table_code, t.label AS table_label, t.table_number
         FROM waiter_requests wr
         JOIN tables t ON t.id = wr.table_id
         WHERE wr.id = ? LIMIT 1`,
      )
      .get(requestId) as unknown as WaiterRequestRow;

    const request = mapWaiterRequest(row);
    writeAuditLog(ctx.db, {
      actorRole: 'manager',
      actorId: req.staffUser!.id,
      action: 'waiter_request_handled',
      entityType: 'waiter_request',
      entityId: requestId,
    });
    ctx.sse.broadcastWaiterRequestEvent('waiter_request:updated', request);

    res.json({ request });
  });

  // Bills & Payments
  router.get('/manager/bills', managerAuth, (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;
    res.json({ bills: getBillsWithPayments(ctx.db, status || undefined) });
  });

  router.patch('/manager/bills/:id/discount', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = billDiscountSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const billId = req.params.id;
    const existing = ctx.db
      .prepare(`SELECT * FROM bills WHERE id = ? LIMIT 1`)
      .get(billId) as unknown as BillRow | undefined;

    if (!existing) {
      res.status(404).json(formatApiError('NOT_FOUND', { entity: 'bill' }, lang));
      return;
    }
    if (existing.status === 'settled') {
      res.status(409).json(formatApiError('BILL_ALREADY_SETTLED', {}, lang));
      return;
    }

    if (parsed.data.discountAmount > existing.subtotal) {
      res.status(400).json(
        formatApiError(
          'VALIDATION_ERROR',
          {
            reason: 'discount_exceeds_subtotal',
            subtotal: existing.subtotal,
            discountAmount: parsed.data.discountAmount,
          },
          lang,
        ),
      );
      return;
    }

    const totals = calculateBillTotals(
      existing.subtotal,
      existing.tax_percent,
      parsed.data.discountAmount,
    );
    const now = new Date().toISOString();

    const { bill, supersededPayments } = withTransaction(ctx.db, () => {
      ctx.db
        .prepare(
          `UPDATE bills
           SET discount_amount = ?, tax_amount = ?, total_amount = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          totals.discountAmount,
          totals.taxAmount,
          totals.totalAmount,
          now,
          billId,
        );

      const staleRows = ctx.db
        .prepare(
          `SELECT id FROM payments
           WHERE bill_id = ? AND status IN ('pending', 'cash_pending') AND ABS(amount - ?) > 0.01`,
        )
        .all(billId, totals.totalAmount) as Array<{ id: string }>;

      if (staleRows.length > 0) {
        ctx.db
          .prepare(
            `UPDATE payments
             SET status = 'failed', note = 'Superseded by updated bill total', updated_at = ?
             WHERE bill_id = ? AND status IN ('pending', 'cash_pending') AND ABS(amount - ?) > 0.01`,
          )
          .run(now, billId, totals.totalAmount);
      }

      const updatedRow = ctx.db
        .prepare(`SELECT * FROM bills WHERE id = ? LIMIT 1`)
        .get(billId) as unknown as BillRow;

      const superseded =
        staleRows.length > 0
          ? (ctx.db
              .prepare(
                `SELECT * FROM payments WHERE id IN (${staleRows.map(() => '?').join(', ')})`,
              )
              .all(...staleRows.map((r) => r.id)) as unknown as PaymentRow[]).map(
              mapPayment,
            )
          : [];

      writeAuditLog(ctx.db, {
        actorRole: 'manager',
        actorId: req.staffUser!.id,
        action: 'bill_discount_updated',
        entityType: 'bill',
        entityId: billId,
        details: { discountAmount: totals.discountAmount, totalAmount: totals.totalAmount },
      });

      return { bill: mapBill(updatedRow), supersededPayments: superseded };
    });

    for (const stalePay of supersededPayments) {
      ctx.sse.broadcastPaymentUpdated(stalePay, bill);
    }
    ctx.sse.broadcastBillUpdated(bill);
    res.json({ bill });
  });

  router.patch('/manager/payments/:id/confirm', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = confirmPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const paymentId = req.params.id;
    const { status, receivedAmount, note } = parsed.data;
    const now = new Date().toISOString();

    type ConfirmOutcome =
      | {
          ok: true;
          payment: ReturnType<typeof mapPayment>;
          bill: ReturnType<typeof mapBill>;
          supersededPayments: Array<ReturnType<typeof mapPayment>>;
        }
      | {
          ok: false;
          httpStatus: number;
          body: ReturnType<typeof formatApiError>;
          stalePayment?: ReturnType<typeof mapPayment>;
          bill?: ReturnType<typeof mapBill>;
        };

    const outcome: ConfirmOutcome = withTransaction(ctx.db, () => {
      const paymentRow = ctx.db
        .prepare(`SELECT * FROM payments WHERE id = ? LIMIT 1`)
        .get(paymentId) as unknown as PaymentRow | undefined;

      if (!paymentRow) {
        return {
          ok: false,
          httpStatus: 404,
          body: formatApiError('NOT_FOUND', { entity: 'payment' }, lang),
        };
      }

      const billRow = ctx.db
        .prepare(`SELECT * FROM bills WHERE id = ? LIMIT 1`)
        .get(paymentRow.bill_id) as unknown as BillRow | undefined;

      if (!billRow) {
        return {
          ok: false,
          httpStatus: 404,
          body: formatApiError('NOT_FOUND', { entity: 'bill' }, lang),
        };
      }

      if (billRow.status === 'settled') {
        return {
          ok: false,
          httpStatus: 409,
          body: formatApiError('BILL_ALREADY_SETTLED', {}, lang),
        };
      }

      if (paymentRow.status !== 'pending' && paymentRow.status !== 'cash_pending') {
        return {
          ok: false,
          httpStatus: 409,
          body: formatApiError(
            'PAYMENT_FAILED',
            {
              reason: 'payment_already_resolved',
              currentStatus: paymentRow.status,
            },
            lang,
          ),
        };
      }

      if (
        (status === 'cash_confirmed' && paymentRow.method !== 'cash') ||
        (status === 'paid' && paymentRow.method !== 'upi' && paymentRow.method !== 'qr')
      ) {
        return {
          ok: false,
          httpStatus: 400,
          body: formatApiError(
            'VALIDATION_ERROR',
            {
              reason: 'method_status_mismatch',
              method: paymentRow.method,
              targetStatus: status,
            },
            lang,
          ),
        };
      }

      if (
        status !== 'failed' &&
        Math.abs(paymentRow.amount - billRow.total_amount) > 0.01
      ) {
        ctx.db
          .prepare(
            `UPDATE payments
             SET status = 'failed', note = 'Superseded by updated bill total', updated_at = ?
             WHERE id = ?`,
          )
          .run(now, paymentId);

        const markedRow = ctx.db
          .prepare(`SELECT * FROM payments WHERE id = ? LIMIT 1`)
          .get(paymentId) as unknown as PaymentRow;

        return {
          ok: false,
          httpStatus: 409,
          body: formatApiError(
            'PAYMENT_FAILED',
            {
              reason: 'stale_payment_amount',
              paymentAmount: paymentRow.amount,
              billTotalAmount: billRow.total_amount,
            },
            lang,
          ),
          stalePayment: mapPayment(markedRow),
          bill: mapBill(billRow),
        };
      }

      let changeReturned = 0;
      const finalReceived: number | null = receivedAmount ?? null;

      if (status === 'cash_confirmed') {
        if (receivedAmount === undefined || receivedAmount < paymentRow.amount) {
          return {
            ok: false,
            httpStatus: 400,
            body: formatApiError(
              'VALIDATION_ERROR',
              {
                reason: 'insufficient_cash_received',
                requiredAmount: paymentRow.amount,
                receivedAmount: receivedAmount ?? null,
              },
              lang,
            ),
          };
        }
        changeReturned = round2(receivedAmount - paymentRow.amount);
      }

      const confirmedAt = status === 'failed' ? null : now;

      ctx.db
        .prepare(
          `UPDATE payments
           SET status = ?, received_amount = ?, change_returned = ?,
               confirmed_by = ?, note = ?, updated_at = ?, confirmed_at = ?
           WHERE id = ?`,
        )
        .run(
          status,
          finalReceived,
          changeReturned,
          req.staffUser!.id,
          note ?? '',
          now,
          confirmedAt,
          paymentId,
        );

      let supersededPayments: Array<ReturnType<typeof mapPayment>> = [];
      if (status === 'paid' || status === 'cash_confirmed') {
        ctx.db
          .prepare(`UPDATE bills SET status = 'settled', updated_at = ? WHERE id = ?`)
          .run(now, paymentRow.bill_id);

        const otherPending = ctx.db
          .prepare(
            `SELECT id FROM payments
             WHERE bill_id = ? AND id != ? AND status IN ('pending', 'cash_pending')`,
          )
          .all(paymentRow.bill_id, paymentId) as Array<{ id: string }>;

        if (otherPending.length > 0) {
          ctx.db
            .prepare(
              `UPDATE payments
               SET status = 'failed', note = 'Superseded by settled bill', updated_at = ?
               WHERE bill_id = ? AND id != ? AND status IN ('pending', 'cash_pending')`,
            )
            .run(now, paymentRow.bill_id, paymentId);

          supersededPayments = (
            ctx.db
              .prepare(
                `SELECT * FROM payments WHERE id IN (${otherPending.map(() => '?').join(', ')})`,
              )
              .all(...otherPending.map((r) => r.id)) as unknown as PaymentRow[]
          ).map(mapPayment);
        }
      }

      const updatedPayRow = ctx.db
        .prepare(`SELECT * FROM payments WHERE id = ? LIMIT 1`)
        .get(paymentId) as unknown as PaymentRow;
      const updatedBillRow = ctx.db
        .prepare(`SELECT * FROM bills WHERE id = ? LIMIT 1`)
        .get(paymentRow.bill_id) as unknown as BillRow;

      writeAuditLog(ctx.db, {
        actorRole: 'manager',
        actorId: req.staffUser!.id,
        action: 'payment_confirmed',
        entityType: 'payment',
        entityId: paymentId,
        details: {
          status,
          amount: paymentRow.amount,
          receivedAmount: finalReceived,
          changeReturned,
        },
      });

      return {
        ok: true,
        payment: mapPayment(updatedPayRow),
        bill: mapBill(updatedBillRow),
        supersededPayments,
      };
    });

    if (!outcome.ok) {
      if (outcome.stalePayment) {
        ctx.sse.broadcastPaymentUpdated(outcome.stalePayment, outcome.bill);
      }
      res.status(outcome.httpStatus).json(outcome.body);
      return;
    }

    for (const sp of outcome.supersededPayments) {
      ctx.sse.broadcastPaymentUpdated(sp, outcome.bill);
    }
    ctx.sse.broadcastPaymentUpdated(outcome.payment, outcome.bill);
    ctx.sse.broadcastBillUpdated(outcome.bill);
    res.json({ payment: outcome.payment, bill: outcome.bill });
  });

  // Menu & Categories
  router.get('/manager/menu', managerAuth, (_req, res) => {
    res.json({ categories: getMenuCategoriesWithItems(ctx.db, true) });
  });

  router.post('/manager/categories', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = menuCategoryInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const maxRow = ctx.db
      .prepare(
        `SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM menu_categories WHERE is_deleted = 0`,
      )
      .get() as { max_order: number };

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const sortOrder = parsed.data.sortOrder ?? (maxRow?.max_order ?? 0) + 1;

    ctx.db
      .prepare(
        `INSERT INTO menu_categories (
          id, restaurant_id, name_mr, name_en, description_mr, description_en,
          sort_order, is_active, is_deleted, created_at, updated_at
        ) VALUES (?, 'savali-main', ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        id,
        parsed.data.nameMr,
        parsed.data.nameEn,
        parsed.data.descriptionMr ?? '',
        parsed.data.descriptionEn ?? '',
        sortOrder,
        parsed.data.isActive ? 1 : 0,
        now,
        now,
      );

    const row = ctx.db
      .prepare(`SELECT * FROM menu_categories WHERE id = ? LIMIT 1`)
      .get(id) as unknown as CategoryRow;

    writeAuditLog(ctx.db, {
      actorRole: 'manager',
      actorId: req.staffUser!.id,
      action: 'category_created',
      entityType: 'menu_category',
      entityId: id,
    });

    res.status(201).json({ category: mapCategory(row) });
  });

  router.put('/manager/categories/reorder', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = reorderCategoriesSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const now = new Date().toISOString();
    withTransaction(ctx.db, () => {
      const stmt = ctx.db.prepare(
        `UPDATE menu_categories SET sort_order = ?, updated_at = ? WHERE id = ? AND is_deleted = 0`,
      );
      parsed.data.categoryIds.forEach((categoryId, index) => {
        stmt.run(index + 1, now, categoryId);
      });
    });

    res.json({ categories: getMenuCategoriesWithItems(ctx.db, true) });
  });

  router.patch('/manager/categories/:id', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = menuCategoryUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const categoryId = req.params.id;
    const existing = ctx.db
      .prepare(`SELECT * FROM menu_categories WHERE id = ? AND is_deleted = 0 LIMIT 1`)
      .get(categoryId) as unknown as CategoryRow | undefined;

    if (!existing) {
      res.status(404).json(formatApiError('NOT_FOUND', { entity: 'category' }, lang));
      return;
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    ctx.db
      .prepare(
        `UPDATE menu_categories
         SET name_mr = ?, name_en = ?, description_mr = ?, description_en = ?,
             sort_order = ?, is_active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        d.nameMr ?? existing.name_mr,
        d.nameEn ?? existing.name_en,
        d.descriptionMr ?? existing.description_mr,
        d.descriptionEn ?? existing.description_en,
        d.sortOrder ?? existing.sort_order,
        d.isActive !== undefined ? (d.isActive ? 1 : 0) : existing.is_active,
        now,
        categoryId,
      );

    const updated = ctx.db
      .prepare(`SELECT * FROM menu_categories WHERE id = ? LIMIT 1`)
      .get(categoryId) as unknown as CategoryRow;

    res.json({ category: mapCategory(updated) });
  });

  router.delete('/manager/categories/:id', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const categoryId = req.params.id;

    const existing = ctx.db
      .prepare(`SELECT id FROM menu_categories WHERE id = ? AND is_deleted = 0 LIMIT 1`)
      .get(categoryId) as { id: string } | undefined;

    if (!existing) {
      res.status(404).json(formatApiError('NOT_FOUND', { entity: 'category' }, lang));
      return;
    }

    const itemCount = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM menu_items WHERE category_id = ? AND is_deleted = 0`,
      )
      .get(categoryId) as { cnt: number };

    if (itemCount.cnt > 0) {
      res
        .status(409)
        .json(formatApiError('CATEGORY_HAS_ITEMS', { itemCount: itemCount.cnt }, lang));
      return;
    }

    const now = new Date().toISOString();
    ctx.db
      .prepare(`UPDATE menu_categories SET is_deleted = 1, is_active = 0, updated_at = ? WHERE id = ?`)
      .run(now, categoryId);

    res.json({ deleted: true });
  });

  router.post('/manager/items', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = menuItemInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const d = parsed.data;
    const category = ctx.db
      .prepare(`SELECT id FROM menu_categories WHERE id = ? AND is_deleted = 0 LIMIT 1`)
      .get(d.categoryId) as { id: string } | undefined;

    if (!category) {
      res.status(404).json(formatApiError('NOT_FOUND', { entity: 'category' }, lang));
      return;
    }

    const maxRow = ctx.db
      .prepare(
        `SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM menu_items WHERE category_id = ? AND is_deleted = 0`,
      )
      .get(d.categoryId) as { max_order: number };

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const sortOrder = d.sortOrder ?? (maxRow?.max_order ?? 0) + 1;

    ctx.db
      .prepare(
        `INSERT INTO menu_items (
          id, category_id, name_mr, name_en, description_mr, description_en,
          price, image_url, model_glb_url, is_veg, is_available,
          needs_price_review, sort_order, is_deleted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        id,
        d.categoryId,
        d.nameMr,
        d.nameEn,
        d.descriptionMr ?? '',
        d.descriptionEn ?? '',
        round2(d.price),
        d.imageUrl ?? '',
        d.modelGlbUrl ?? '',
        d.isVeg ? 1 : 0,
        d.isAvailable ? 1 : 0,
        d.needsPriceReview ? 1 : 0,
        sortOrder,
        now,
        now,
      );

    const row = ctx.db
      .prepare(`SELECT * FROM menu_items WHERE id = ? LIMIT 1`)
      .get(id) as unknown as MenuItemRow;

    writeAuditLog(ctx.db, {
      actorRole: 'manager',
      actorId: req.staffUser!.id,
      action: 'menu_item_created',
      entityType: 'menu_item',
      entityId: id,
    });

    res.status(201).json({ item: mapMenuItem(row) });
  });

  router.patch('/manager/items/:id', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = menuItemUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const itemId = req.params.id;
    const existing = ctx.db
      .prepare(`SELECT * FROM menu_items WHERE id = ? AND is_deleted = 0 LIMIT 1`)
      .get(itemId) as unknown as MenuItemRow | undefined;

    if (!existing) {
      res.status(404).json(formatApiError('NOT_FOUND', { entity: 'menu_item' }, lang));
      return;
    }

    const d = parsed.data;
    if (d.categoryId && d.categoryId !== existing.category_id) {
      const catExists = ctx.db
        .prepare(`SELECT id FROM menu_categories WHERE id = ? AND is_deleted = 0 LIMIT 1`)
        .get(d.categoryId);
      if (!catExists) {
        res.status(404).json(formatApiError('NOT_FOUND', { entity: 'category' }, lang));
        return;
      }
    }

    const now = new Date().toISOString();
    ctx.db
      .prepare(
        `UPDATE menu_items
         SET category_id = ?, name_mr = ?, name_en = ?, description_mr = ?, description_en = ?,
             price = ?, image_url = ?, model_glb_url = ?, is_veg = ?, is_available = ?,
             needs_price_review = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        d.categoryId ?? existing.category_id,
        d.nameMr ?? existing.name_mr,
        d.nameEn ?? existing.name_en,
        d.descriptionMr ?? existing.description_mr,
        d.descriptionEn ?? existing.description_en,
        d.price !== undefined ? round2(d.price) : existing.price,
        d.imageUrl ?? existing.image_url,
        d.modelGlbUrl ?? existing.model_glb_url,
        d.isVeg !== undefined ? (d.isVeg ? 1 : 0) : existing.is_veg,
        d.isAvailable !== undefined ? (d.isAvailable ? 1 : 0) : existing.is_available,
        d.needsPriceReview !== undefined
          ? d.needsPriceReview
            ? 1
            : 0
          : existing.needs_price_review,
        d.sortOrder ?? existing.sort_order,
        now,
        itemId,
      );

    const updated = ctx.db
      .prepare(`SELECT * FROM menu_items WHERE id = ? LIMIT 1`)
      .get(itemId) as unknown as MenuItemRow;

    res.json({ item: mapMenuItem(updated) });
  });

  router.delete('/manager/items/:id', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const itemId = req.params.id;
    const existing = ctx.db
      .prepare(`SELECT id FROM menu_items WHERE id = ? AND is_deleted = 0 LIMIT 1`)
      .get(itemId) as { id: string } | undefined;

    if (!existing) {
      res.status(404).json(formatApiError('NOT_FOUND', { entity: 'menu_item' }, lang));
      return;
    }

    const now = new Date().toISOString();
    ctx.db
      .prepare(`UPDATE menu_items SET is_deleted = 1, is_available = 0, updated_at = ? WHERE id = ?`)
      .run(now, itemId);

    writeAuditLog(ctx.db, {
      actorRole: 'manager',
      actorId: req.staffUser!.id,
      action: 'menu_item_deleted',
      entityType: 'menu_item',
      entityId: itemId,
    });

    res.json({ deleted: true });
  });

  // Image Uploads (Local fallback with 2 MB limit)
  router.post('/manager/uploads', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = uploadImageSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const { mimeType, dataBase64 } = parsed.data;
    const stripped = dataBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buffer = Buffer.from(stripped, 'base64');

    const MAX_BYTES = 2 * 1024 * 1024;
    if (buffer.length === 0 || buffer.length > MAX_BYTES) {
      res.status(400).json(
        formatApiError(
          'VALIDATION_ERROR',
          {
            reason: 'invalid_file_size',
            maxBytes: MAX_BYTES,
            receivedBytes: buffer.length,
          },
          lang,
        ),
      );
      return;
    }

    const extMap: Record<typeof mimeType, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    const ext = extMap[mimeType];
    const fileName = `${crypto.randomUUID()}.${ext}`;

    fs.mkdirSync(ctx.env.UPLOADS_DIR, { recursive: true });
    fs.writeFileSync(path.join(ctx.env.UPLOADS_DIR, fileName), buffer);

    res.status(201).json({
      url: `/uploads/${fileName}`,
      storage: 'local',
    });
  });

  // Tables & QR Management
  router.get('/manager/tables', managerAuth, (_req, res) => {
    res.json({
      tables: getTablesWithActiveQr(
        ctx.db,
        ctx.env.QR_SIGNING_SECRET,
        ctx.env.FRONTEND_URL,
      ),
    });
  });

  router.get('/manager/tables/qr-sheet', managerAuth, async (_req, res) => {
    const tables = getTablesWithActiveQr(
      ctx.db,
      ctx.env.QR_SIGNING_SECRET,
      ctx.env.FRONTEND_URL,
    );

    const cards: QrCardSheetItem[] = [];
    for (const table of tables) {
      if (!table.scanUrl || !table.activeQr) continue;
      const qrSvg = await QRCode.toString(table.scanUrl, {
        type: 'svg',
        margin: 1,
        width: 220,
      });
      const qrDataUrl = await QRCode.toDataURL(table.scanUrl, {
        margin: 1,
        width: 300,
      });
      cards.push({
        tableId: table.id,
        tableCode: table.tableCode,
        tableNumber: table.tableNumber,
        label: table.label,
        waiterPin: table.waiterPin,
        isActive: table.isActive,
        qrVersion: table.activeQr.version,
        scanUrl: table.scanUrl,
        qrSvg,
        qrDataUrl,
      });
    }

    res.json({ cards });
  });

  router.post('/manager/tables', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = tableInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const { tableNumber, label, capacity } = parsed.data;
    const duplicate = ctx.db
      .prepare(`SELECT id FROM tables WHERE table_number = ? LIMIT 1`)
      .get(tableNumber);
    if (duplicate) {
      res.status(409).json(
        formatApiError(
          'VALIDATION_ERROR',
          { reason: 'table_number_exists', tableNumber },
          lang,
        ),
      );
      return;
    }

    const waiterPin = parsed.data.waiterPin ?? generateUniqueWaiterPin(ctx.db);
    const tableCode = `QR-${String(tableNumber).padStart(2, '0')}`;
    const tableId = crypto.randomUUID();
    const qrId = crypto.randomUUID();
    const now = new Date().toISOString();

    const rawToken = generateQrToken(qrId, ctx.env.QR_SIGNING_SECRET);
    const tokenHash = hashToken(rawToken);
    const tokenCiphertext = encryptText(rawToken, ctx.env.QR_SIGNING_SECRET);

    withTransaction(ctx.db, () => {
      ctx.db
        .prepare(
          `INSERT INTO tables (
            id, restaurant_id, table_code, table_number, label, capacity, waiter_pin, is_active, created_at, updated_at
          ) VALUES (?, 'savali-main', ?, ?, ?, ?, ?, 1, ?, ?)`,
        )
        .run(tableId, tableCode, tableNumber, label, capacity, waiterPin, now, now);

      ctx.db
        .prepare(
          `INSERT INTO qr_codes (id, table_id, token_hash, token_ciphertext, version, status, created_at, revoked_at)
           VALUES (?, ?, ?, ?, 1, 'active', ?, NULL)`,
        )
        .run(qrId, tableId, tokenHash, tokenCiphertext, now);

      writeAuditLog(ctx.db, {
        actorRole: 'manager',
        actorId: req.staffUser!.id,
        action: 'table_created',
        entityType: 'table',
        entityId: tableId,
        details: { tableCode, tableNumber },
      });
    });

    const tableRow = ctx.db
      .prepare(`SELECT * FROM tables WHERE id = ? LIMIT 1`)
      .get(tableId) as unknown as TableRow;
    const qrRow = ctx.db
      .prepare(`SELECT * FROM qr_codes WHERE id = ? LIMIT 1`)
      .get(qrId) as unknown as QrCodeRow;

    res.status(201).json({
      table: mapTable(tableRow),
      qrCode: mapQrCode(qrRow),
      scanUrl: buildScanUrl(ctx.env.FRONTEND_URL, rawToken),
    });
  });

  router.patch('/manager/tables/:id', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = tableUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const tableId = req.params.id;
    const existing = ctx.db
      .prepare(`SELECT * FROM tables WHERE id = ? LIMIT 1`)
      .get(tableId) as unknown as TableRow | undefined;

    if (!existing) {
      res.status(404).json(formatApiError('NOT_FOUND', { entity: 'table' }, lang));
      return;
    }

    const d = parsed.data;
    if (d.tableNumber !== undefined && d.tableNumber !== existing.table_number) {
      const dup = ctx.db
        .prepare(`SELECT id FROM tables WHERE table_number = ? AND id != ? LIMIT 1`)
        .get(d.tableNumber, tableId);
      if (dup) {
        res.status(409).json(
          formatApiError(
            'VALIDATION_ERROR',
            { reason: 'table_number_exists', tableNumber: d.tableNumber },
            lang,
          ),
        );
        return;
      }
    }

    const nextTableNumber = d.tableNumber ?? existing.table_number;
    const nextTableCode =
      d.tableNumber !== undefined
        ? `QR-${String(nextTableNumber).padStart(2, '0')}`
        : existing.table_code;
    const now = new Date().toISOString();

    ctx.db
      .prepare(
        `UPDATE tables
         SET table_code = ?, table_number = ?, label = ?, capacity = ?, waiter_pin = ?, is_active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        nextTableCode,
        nextTableNumber,
        d.label ?? existing.label,
        d.capacity ?? existing.capacity,
        d.waiterPin ?? existing.waiter_pin,
        d.isActive !== undefined ? (d.isActive ? 1 : 0) : existing.is_active,
        now,
        tableId,
      );

    const updated = ctx.db
      .prepare(`SELECT * FROM tables WHERE id = ? LIMIT 1`)
      .get(tableId) as unknown as TableRow;

    res.json({ table: mapTable(updated) });
  });

  router.post('/manager/tables/:id/rotate-qr', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const tableId = req.params.id;
    const existing = ctx.db
      .prepare(`SELECT * FROM tables WHERE id = ? LIMIT 1`)
      .get(tableId) as unknown as TableRow | undefined;

    if (!existing) {
      res.status(404).json(formatApiError('NOT_FOUND', { entity: 'table' }, lang));
      return;
    }

    const now = new Date().toISOString();
    const newQrId = crypto.randomUUID();
    const rawToken = generateQrToken(newQrId, ctx.env.QR_SIGNING_SECRET);
    const tokenHash = hashToken(rawToken);
    const tokenCiphertext = encryptText(rawToken, ctx.env.QR_SIGNING_SECRET);

    const { revokedCount, qrRow } = withTransaction(ctx.db, () => {
      const revokeResult = ctx.db
        .prepare(
          `UPDATE qr_codes SET status = 'revoked', revoked_at = ?
           WHERE table_id = ? AND status = 'active'`,
        )
        .run(now, tableId);

      // Immediately expire active sessions bound to revoked QR codes for this table
      ctx.db
        .prepare(
          `UPDATE sessions SET status = 'expired'
           WHERE table_id = ? AND status = 'active'
             AND qr_code_id IN (SELECT id FROM qr_codes WHERE table_id = ? AND status = 'revoked')`,
        )
        .run(tableId, tableId);

      const maxVerRow = ctx.db
        .prepare(`SELECT COALESCE(MAX(version), 0) AS max_ver FROM qr_codes WHERE table_id = ?`)
        .get(tableId) as { max_ver: number };
      const nextVersion = (maxVerRow?.max_ver ?? 0) + 1;

      ctx.db
        .prepare(
          `INSERT INTO qr_codes (id, table_id, token_hash, token_ciphertext, version, status, created_at, revoked_at)
           VALUES (?, ?, ?, ?, ?, 'active', ?, NULL)`,
        )
        .run(newQrId, tableId, tokenHash, tokenCiphertext, nextVersion, now);

      const inserted = ctx.db
        .prepare(`SELECT * FROM qr_codes WHERE id = ? LIMIT 1`)
        .get(newQrId) as unknown as QrCodeRow;

      writeAuditLog(ctx.db, {
        actorRole: 'manager',
        actorId: req.staffUser!.id,
        action: 'qr_rotated',
        entityType: 'qr_code',
        entityId: newQrId,
        details: {
          tableId,
          tableCode: existing.table_code,
          newVersion: nextVersion,
          revokedCount: Number(revokeResult.changes),
        },
      });

      return {
        revokedCount: Number(revokeResult.changes),
        qrRow: inserted,
      };
    });

    res.json({
      table: mapTable(existing),
      qrCode: mapQrCode(qrRow),
      scanUrl: buildScanUrl(ctx.env.FRONTEND_URL, rawToken),
      revokedCount,
    });
  });

  // Settings
  router.get('/manager/settings', managerAuth, (_req, res) => {
    res.json({ settings: mapRestaurant(getRestaurantRow(ctx.db)) });
  });

  router.patch('/manager/settings', managerAuth, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = restaurantSettingsInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const existing = getRestaurantRow(ctx.db);
    const d = parsed.data;
    const now = new Date().toISOString();

    ctx.db
      .prepare(
        `UPDATE restaurants
         SET name_mr = ?, name_en = ?, tagline_mr = ?, tagline_en = ?,
             address = ?, plus_code = ?, phone = ?, opening_hours = ?,
             latitude = ?, longitude = ?, geofence_radius_meters = ?, gps_mode = ?,
             gst_percent = ?, upi_id = ?, upi_name = ?, upi_qr_image_url = ?,
             turnstile_enabled = ?, about_mr = ?, about_en = ?, updated_at = ?
         WHERE id = 'savali-main'`,
      )
      .run(
        d.nameMr ?? existing.name_mr,
        d.nameEn ?? existing.name_en,
        d.taglineMr ?? existing.tagline_mr,
        d.taglineEn ?? existing.tagline_en,
        d.address ?? existing.address,
        d.plusCode ?? existing.plus_code,
        d.phone ?? existing.phone,
        d.openingHours ?? existing.opening_hours,
        d.latitude ?? existing.latitude,
        d.longitude ?? existing.longitude,
        d.geofenceRadiusMeters ?? existing.geofence_radius_meters,
        d.gpsMode ?? existing.gps_mode,
        d.gstPercent ?? existing.gst_percent,
        d.upiId ?? existing.upi_id,
        d.upiName ?? existing.upi_name,
        d.upiQrImageUrl ?? existing.upi_qr_image_url,
        d.turnstileEnabled !== undefined
          ? d.turnstileEnabled
            ? 1
            : 0
          : existing.turnstile_enabled,
        d.aboutMr ?? existing.about_mr,
        d.aboutEn ?? existing.about_en,
        now,
      );

    const updated = mapRestaurant(getRestaurantRow(ctx.db));
    writeAuditLog(ctx.db, {
      actorRole: 'manager',
      actorId: req.staffUser!.id,
      action: 'settings_updated',
      entityType: 'restaurant',
      entityId: 'savali-main',
    });

    res.json({ settings: updated });
  });

  // SSE stream for Manager
  router.get('/manager/events', requireManager(ctx, true), (_req, res) => {
    ctx.sse.subscribe('manager', res);
  });

  return router;
}
