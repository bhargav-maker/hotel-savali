import crypto from 'node:crypto';
import { Router } from 'express';
import {
  buildUpiUri,
  createOrderSchema,
  formatApiError,
  initiatePaymentSchema,
  round2,
  waiterRequestSchema,
  type OrderItemRecord,
} from '@savali/shared';
import {
  getMenuCategoriesWithItems,
  getOrderWithItemsById,
  getRestaurantRow,
  hydrateOrders,
  mapBill,
  mapPayment,
  mapPublicRestaurant,
  mapWaiterRequest,
  nextOrderNumber,
  recalculateSessionBill,
  writeAuditLog,
  type BillRow,
  type OrderRow,
  type PaymentRow,
  type WaiterRequestRow,
} from '../db/queries.js';
import { withTransaction } from '../db/connection.js';
import { requireCustomerSession, type AppContext } from '../middleware/auth.js';
import { getPreferredLanguage } from '../utils/rateLimit.js';

interface MenuItemJoinRow {
  id: string;
  category_id: string;
  name_mr: string;
  name_en: string;
  price: number;
  is_available: number;
  is_deleted: number;
  category_name_mr: string;
  category_name_en: string;
  category_is_active: number;
  category_is_deleted: number;
}

class OrderConflictError extends Error {
  readonly code: 'BILL_ALREADY_SETTLED' | 'ITEM_UNAVAILABLE';
  readonly details: Record<string, unknown>;

  constructor(
    code: 'BILL_ALREADY_SETTLED' | 'ITEM_UNAVAILABLE',
    details: Record<string, unknown> = {},
  ) {
    super(code);
    this.code = code;
    this.details = details;
  }
}

export function createCustomerRouter(ctx: AppContext): Router {
  const router = Router();
  const customerSessionAuth = requireCustomerSession(ctx, false);
  const customerWriteLimit = ctx.rateLimiter.middleware(
    'customerWrite',
    30,
    5 * 60 * 1000,
  );

  router.get('/customer/session', customerSessionAuth, (req, res) => {
    const { session, table } = req.customerContext!;
    const restaurantRow = getRestaurantRow(ctx.db);
    const restaurant = mapPublicRestaurant(restaurantRow, {
      turnstileSiteKey: ctx.env.TURNSTILE_SITE_KEY,
      googleOauthEnabled: Boolean(ctx.env.GOOGLE_OAUTH_CLIENT_ID),
    });

    res.json({
      session: {
        id: session.id,
        tableId: table.id,
        tableCode: table.tableCode,
        tableNumber: table.tableNumber,
        label: table.label,
        verificationMethod: session.verificationMethod,
        expiresAt: session.expiresAt,
      },
      table,
      restaurant,
    });
  });

  router.get('/customer/menu', customerSessionAuth, (_req, res) => {
    const categories = getMenuCategoriesWithItems(ctx.db, false);
    res.json({ categories });
  });

  router.post(
    '/customer/orders',
    customerSessionAuth,
    customerWriteLimit,
    (req, res) => {
      const lang = getPreferredLanguage(req);
      const parsed = createOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json(
            formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
          );
        return;
      }

      const { session, table } = req.customerContext!;
      const { items, notes, idempotencyKey } = parsed.data;
      const restaurant = getRestaurantRow(ctx.db);

      try {
        const result = withTransaction(ctx.db, () => {
          const existingBill = ctx.db
            .prepare(`SELECT * FROM bills WHERE session_id = ? LIMIT 1`)
            .get(session.id) as unknown as BillRow | undefined;

          if (existingBill && existingBill.status === 'settled') {
            throw new OrderConflictError('BILL_ALREADY_SETTLED');
          }

          if (idempotencyKey) {
            const existingOrderRow = ctx.db
              .prepare(
                `SELECT id FROM orders WHERE session_id = ? AND idempotency_key = ? LIMIT 1`,
              )
              .get(session.id, idempotencyKey) as { id: string } | undefined;

            if (existingOrderRow) {
              const order = getOrderWithItemsById(ctx.db, existingOrderRow.id)!;
              const bill = recalculateSessionBill(
                ctx.db,
                session.id,
                table.id,
                restaurant.gst_percent,
              );
              return { order, bill, idempotentHit: true };
            }
          }

          const requestedIds = Array.from(new Set(items.map((i) => i.menuItemId)));
          const placeholders = requestedIds.map(() => '?').join(', ');
          const menuRows = ctx.db
            .prepare(
              `SELECT
                m.id, m.category_id, m.name_mr, m.name_en, m.price,
                m.is_available, m.is_deleted,
                c.name_mr AS category_name_mr,
                c.name_en AS category_name_en,
                c.is_active AS category_is_active,
                c.is_deleted AS category_is_deleted
               FROM menu_items m
               JOIN menu_categories c ON c.id = m.category_id
               WHERE m.id IN (${placeholders})`,
            )
            .all(...requestedIds) as unknown as MenuItemJoinRow[];

          const menuMap = new Map<string, MenuItemJoinRow>();
          for (const row of menuRows) {
            menuMap.set(row.id, row);
          }

          const unavailableItemIds: string[] = [];
          for (const item of items) {
            const found = menuMap.get(item.menuItemId);
            if (
              !found ||
              found.is_deleted === 1 ||
              found.is_available !== 1 ||
              found.category_is_deleted === 1 ||
              found.category_is_active !== 1
            ) {
              unavailableItemIds.push(item.menuItemId);
            }
          }

          if (unavailableItemIds.length > 0) {
            throw new OrderConflictError('ITEM_UNAVAILABLE', {
              unavailableItemIds,
            });
          }

          const now = new Date().toISOString();
          const orderId = crypto.randomUUID();
          const orderNumber = nextOrderNumber(ctx.db);

          let subtotal = 0;
          const preparedItems: Array<{
            id: string;
            menuItemId: string;
            itemNameMr: string;
            itemNameEn: string;
            categoryNameMr: string;
            categoryNameEn: string;
            unitPrice: number;
            quantity: number;
            lineTotal: number;
            notes: string;
          }> = [];

          for (const item of items) {
            const menu = menuMap.get(item.menuItemId)!;
            const unitPrice = round2(menu.price);
            const lineTotal = round2(unitPrice * item.quantity);
            subtotal = round2(subtotal + lineTotal);
            preparedItems.push({
              id: crypto.randomUUID(),
              menuItemId: menu.id,
              itemNameMr: menu.name_mr,
              itemNameEn: menu.name_en,
              categoryNameMr: menu.category_name_mr,
              categoryNameEn: menu.category_name_en,
              unitPrice,
              quantity: item.quantity,
              lineTotal,
              notes: item.notes ?? '',
            });
          }

          const taxAmount = round2((subtotal * restaurant.gst_percent) / 100);
          const totalAmount = round2(subtotal + taxAmount);

          ctx.db
            .prepare(
              `INSERT INTO orders (
                id, order_number, restaurant_id, table_id, session_id, idempotency_key,
                status, notes, subtotal, tax_amount, total_amount, created_at, updated_at, served_at
              ) VALUES (?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, NULL)`,
            )
            .run(
              orderId,
              orderNumber,
              session.restaurantId,
              table.id,
              session.id,
              idempotencyKey ?? null,
              notes ?? '',
              subtotal,
              taxAmount,
              totalAmount,
              now,
              now,
            );

          const insertItemStmt = ctx.db.prepare(
            `INSERT INTO order_items (
              id, order_id, menu_item_id, item_name_mr, item_name_en,
              category_name_mr, category_name_en, unit_price, quantity, line_total, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          );

          for (const pi of preparedItems) {
            insertItemStmt.run(
              pi.id,
              orderId,
              pi.menuItemId,
              pi.itemNameMr,
              pi.itemNameEn,
              pi.categoryNameMr,
              pi.categoryNameEn,
              pi.unitPrice,
              pi.quantity,
              pi.lineTotal,
              pi.notes,
              now,
            );
          }

          const bill = recalculateSessionBill(
            ctx.db,
            session.id,
            table.id,
            restaurant.gst_percent,
          );

          writeAuditLog(ctx.db, {
            actorRole: 'customer',
            actorId: session.id,
            action: 'order_created',
            entityType: 'order',
            entityId: orderId,
            details: {
              orderNumber,
              tableCode: table.tableCode,
              totalAmount,
              itemCount: preparedItems.length,
            },
          });

          const order = getOrderWithItemsById(ctx.db, orderId)!;
          return { order, bill, idempotentHit: false };
        });

        if (!result.idempotentHit) {
          ctx.sse.broadcastOrderEvent('order:created', result.order);
          ctx.sse.broadcastBillUpdated(result.bill);
        }

        res.status(result.idempotentHit ? 200 : 201).json({
          order: result.order,
          bill: result.bill,
        });
      } catch (error) {
        if (error instanceof OrderConflictError) {
          res.status(409).json(formatApiError(error.code, error.details, lang));
          return;
        }
        throw error;
      }
    },
  );

  router.get('/customer/orders', customerSessionAuth, (req, res) => {
    const { session } = req.customerContext!;
    const rows = ctx.db
      .prepare(
        `SELECT o.*, t.table_code, t.label AS table_label, t.table_number
         FROM orders o
         JOIN tables t ON t.id = o.table_id
         WHERE o.session_id = ?
         ORDER BY o.created_at DESC`,
      )
      .all(session.id) as unknown as OrderRow[];

    res.json({ orders: hydrateOrders(ctx.db, rows) });
  });

  router.post(
    '/customer/waiter-requests',
    customerSessionAuth,
    customerWriteLimit,
    (req, res) => {
      const lang = getPreferredLanguage(req);
      const parsed = waiterRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json(
            formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
          );
        return;
      }

      const { session, table } = req.customerContext!;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      ctx.db
        .prepare(
          `INSERT INTO waiter_requests (
            id, table_id, session_id, type, note, status, handled_by, created_at, handled_at
          ) VALUES (?, ?, ?, ?, ?, 'pending', NULL, ?, NULL)`,
        )
        .run(id, table.id, session.id, parsed.data.type, parsed.data.note ?? '', now);

      const row = ctx.db
        .prepare(
          `SELECT wr.*, t.table_code, t.label AS table_label, t.table_number
           FROM waiter_requests wr
           JOIN tables t ON t.id = wr.table_id
           WHERE wr.id = ? LIMIT 1`,
        )
        .get(id) as unknown as WaiterRequestRow;

      const request = mapWaiterRequest(row);
      ctx.sse.broadcastWaiterRequestEvent('waiter_request:created', request);

      res.status(201).json({ request });
    },
  );

  router.get('/customer/waiter-requests', customerSessionAuth, (req, res) => {
    const { session } = req.customerContext!;
    const rows = ctx.db
      .prepare(
        `SELECT wr.*, t.table_code, t.label AS table_label, t.table_number
         FROM waiter_requests wr
         JOIN tables t ON t.id = wr.table_id
         WHERE wr.session_id = ?
         ORDER BY wr.created_at DESC`,
      )
      .all(session.id) as unknown as WaiterRequestRow[];

    res.json({ requests: rows.map(mapWaiterRequest) });
  });

  router.get('/customer/bill', customerSessionAuth, (req, res) => {
    const { session, table } = req.customerContext!;
    const restaurant = getRestaurantRow(ctx.db);
    const bill = recalculateSessionBill(
      ctx.db,
      session.id,
      table.id,
      restaurant.gst_percent,
    );

    const orderRows = ctx.db
      .prepare(
        `SELECT o.*, t.table_code, t.label AS table_label, t.table_number
         FROM orders o
         JOIN tables t ON t.id = o.table_id
         WHERE o.session_id = ?
         ORDER BY o.created_at ASC`,
      )
      .all(session.id) as unknown as OrderRow[];

    const orders = hydrateOrders(ctx.db, orderRows);
    const items: OrderItemRecord[] = [];
    for (const order of orders) {
      if (order.status !== 'rejected' && order.status !== 'cancelled') {
        items.push(...order.items);
      }
    }

    const paymentRows = ctx.db
      .prepare(
        `SELECT * FROM payments WHERE bill_id = ? ORDER BY created_at DESC`,
      )
      .all(bill.id) as unknown as PaymentRow[];
    const payments = paymentRows.map(mapPayment);

    const upiUri = buildUpiUri({
      upiId: restaurant.upi_id,
      upiName: restaurant.upi_name,
      amount: bill.totalAmount,
      orderRef: bill.billNumber,
      note: `Hotel Savali ${table.tableCode}`,
    });

    res.json({
      bill,
      items,
      orders,
      payments,
      upiUri,
      upiQrImageUrl: restaurant.upi_qr_image_url ?? '',
      upiId: restaurant.upi_id ?? '',
      upiName: restaurant.upi_name ?? 'Hotel Savali Pure Veg',
    });
  });

  router.post(
    '/customer/payments/initiate',
    customerSessionAuth,
    customerWriteLimit,
    (req, res) => {
      const lang = getPreferredLanguage(req);
      const parsed = initiatePaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json(
            formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
          );
        return;
      }

      const { session, table } = req.customerContext!;
      const restaurant = getRestaurantRow(ctx.db);
      const { method, utrReference } = parsed.data;

      try {
        const result = withTransaction(ctx.db, () => {
          const bill = recalculateSessionBill(
            ctx.db,
            session.id,
            table.id,
            restaurant.gst_percent,
          );

          if (bill.status === 'settled') {
            throw new OrderConflictError('BILL_ALREADY_SETTLED');
          }

          const now = new Date().toISOString();

          // Supersede any prior unconfirmed payments for this bill
          ctx.db
            .prepare(
              `UPDATE payments
               SET status = 'failed', note = 'Superseded by new payment attempt', updated_at = ?
               WHERE bill_id = ? AND status IN ('pending', 'cash_pending')`,
            )
            .run(now, bill.id);

          const paymentId = crypto.randomUUID();
          const initialStatus = method === 'cash' ? 'cash_pending' : 'pending';

          ctx.db
            .prepare(
              `INSERT INTO payments (
                id, bill_id, session_id, table_id, method, status, amount,
                received_amount, change_returned, utr_reference, confirmed_by,
                note, created_at, updated_at, confirmed_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, NULL, '', ?, ?, NULL)`,
            )
            .run(
              paymentId,
              bill.id,
              session.id,
              table.id,
              method,
              initialStatus,
              bill.totalAmount,
              utrReference ?? '',
              now,
              now,
            );

          const paymentRow = ctx.db
            .prepare(`SELECT * FROM payments WHERE id = ? LIMIT 1`)
            .get(paymentId) as unknown as PaymentRow;

          writeAuditLog(ctx.db, {
            actorRole: 'customer',
            actorId: session.id,
            action: 'payment_initiated',
            entityType: 'payment',
            entityId: paymentId,
            details: {
              billId: bill.id,
              method,
              status: initialStatus,
              amount: bill.totalAmount,
            },
          });

          return {
            payment: mapPayment(paymentRow),
            bill,
          };
        });

        const upiUri =
          method === 'upi' || method === 'qr'
            ? buildUpiUri({
                upiId: restaurant.upi_id,
                upiName: restaurant.upi_name,
                amount: result.bill.totalAmount,
                orderRef: result.bill.billNumber,
                note: `Hotel Savali ${table.tableCode}`,
              })
            : null;

        ctx.sse.broadcastPaymentUpdated(result.payment, result.bill);

        res.status(201).json({
          payment: result.payment,
          bill: result.bill,
          upiUri,
        });
      } catch (error) {
        if (error instanceof OrderConflictError) {
          res.status(409).json(formatApiError(error.code, error.details, lang));
          return;
        }
        throw error;
      }
    },
  );

  router.get(
    '/customer/events',
    requireCustomerSession(ctx, true),
    (req, res) => {
      const { session } = req.customerContext!;
      ctx.sse.subscribe(`customer:${session.id}`, res);
    },
  );

  return router;
}
