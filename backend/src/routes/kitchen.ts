import { Router } from 'express';
import {
  formatApiError,
  isValidOrderTransition,
  updateOrderStatusSchema,
  type OrderStatus,
} from '@savali/shared';
import {
  getOrderWithItemsById,
  getRestaurantRow,
  hydrateOrders,
  mapWaiterRequest,
  recalculateSessionBill,
  writeAuditLog,
  type OrderRow,
  type WaiterRequestRow,
} from '../db/queries.js';
import { withTransaction } from '../db/connection.js';
import { requireKitchenOrManager, type AppContext } from '../middleware/auth.js';
import { getPreferredLanguage } from '../utils/rateLimit.js';
import { toKitchenOrderView } from '../utils/sse.js';

export function createKitchenRouter(ctx: AppContext): Router {
  const router = Router();
  const kitchenAuth = requireKitchenOrManager(ctx, false);

  router.get('/kitchen/orders', kitchenAuth, (req, res) => {
    const statusQuery =
      typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const statuses = statusQuery
      ? statusQuery
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    let rows: OrderRow[];
    if (statuses.length > 0) {
      const placeholders = statuses.map(() => '?').join(', ');
      rows = ctx.db
        .prepare(
          `SELECT o.*, t.table_code, t.label AS table_label, t.table_number
           FROM orders o
           JOIN tables t ON t.id = o.table_id
           WHERE o.status IN (${placeholders})
           ORDER BY o.created_at ASC`,
        )
        .all(...statuses) as unknown as OrderRow[];
    } else {
      rows = ctx.db
        .prepare(
          `SELECT o.*, t.table_code, t.label AS table_label, t.table_number
           FROM orders o
           JOIN tables t ON t.id = o.table_id
           ORDER BY
             CASE WHEN o.status IN ('new', 'accepted', 'preparing', 'ready') THEN 0 ELSE 1 END,
             o.created_at ASC
           LIMIT 200`,
        )
        .all() as unknown as OrderRow[];
    }

    const hydrated = hydrateOrders(ctx.db, rows);
    res.json({ orders: hydrated.map(toKitchenOrderView) });
  });

  router.patch('/kitchen/orders/:id/status', kitchenAuth, (req, res) => {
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
        actorRole: req.staffUser!.role,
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

    res.json({ order: toKitchenOrderView(updatedOrder) });
  });

  router.get('/kitchen/waiter-requests', kitchenAuth, (req, res) => {
    const statusQuery =
      typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const rows = (
      statusQuery
        ? ctx.db
            .prepare(
              `SELECT wr.*, t.table_code, t.label AS table_label, t.table_number
               FROM waiter_requests wr
               JOIN tables t ON t.id = wr.table_id
               WHERE wr.status = ?
               ORDER BY wr.created_at DESC
               LIMIT 100`,
            )
            .all(statusQuery)
        : ctx.db
            .prepare(
              `SELECT wr.*, t.table_code, t.label AS table_label, t.table_number
               FROM waiter_requests wr
               JOIN tables t ON t.id = wr.table_id
               ORDER BY CASE WHEN wr.status = 'pending' THEN 0 ELSE 1 END, wr.created_at DESC
               LIMIT 100`,
            )
            .all()
    ) as unknown as WaiterRequestRow[];

    res.json({ requests: rows.map(mapWaiterRequest) });
  });

  router.patch('/kitchen/waiter-requests/:id/handle', kitchenAuth, (req, res) => {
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
      actorRole: req.staffUser!.role,
      actorId: req.staffUser!.id,
      action: 'waiter_request_handled',
      entityType: 'waiter_request',
      entityId: requestId,
    });
    ctx.sse.broadcastWaiterRequestEvent('waiter_request:updated', request);

    res.json({ request });
  });

  router.get('/kitchen/events', requireKitchenOrManager(ctx, true), (_req, res) => {
    ctx.sse.subscribe('kitchen', res);
  });

  return router;
}
