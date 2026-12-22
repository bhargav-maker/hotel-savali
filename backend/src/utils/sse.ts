import type { Response } from 'express';
import type {
  BillRecord,
  KitchenOrderView,
  OrderWithItems,
  PaymentRecord,
  WaiterRequestRecord,
} from '@savali/shared';

export type SseChannel = 'kitchen' | 'manager' | `customer:${string}`;

interface SseClient {
  id: string;
  channel: SseChannel;
  res: Response;
}

export function toKitchenOrderView(order: OrderWithItems): KitchenOrderView {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    tableId: order.tableId,
    tableCode: order.tableCode,
    tableLabel: order.tableLabel,
    tableNumber: order.tableNumber,
    status: order.status,
    notes: order.notes,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    servedAt: order.servedAt,
    items: order.items.map((item) => ({
      id: item.id,
      menuItemId: item.menuItemId,
      itemNameMr: item.itemNameMr,
      itemNameEn: item.itemNameEn,
      categoryNameMr: item.categoryNameMr,
      categoryNameEn: item.categoryNameEn,
      quantity: item.quantity,
      notes: item.notes,
    })),
  };
}

function sanitizeKitchenPayload(eventName: string, payload: unknown): unknown {
  if (!payload || typeof payload !== 'object') return payload;
  const record = payload as Record<string, unknown>;

  if (eventName.startsWith('order:') && 'order' in record && record.order && typeof record.order === 'object') {
    const orderObj = record.order as OrderWithItems;
    return { order: toKitchenOrderView(orderObj) };
  }

  // Strip any financial fields defensively from any kitchen-bound object
  const forbiddenKeys = new Set([
    'subtotal',
    'taxAmount',
    'taxPercent',
    'discountAmount',
    'totalAmount',
    'unitPrice',
    'lineTotal',
    'receivedAmount',
    'changeReturned',
    'payments',
    'bill',
    'revenue',
    'todayRevenue',
    'averageOrderValue',
  ]);

  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (!forbiddenKeys.has(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

export class SseHub {
  private readonly channels = new Map<SseChannel, Set<SseClient>>();
  private readonly heartbeatTimer: NodeJS.Timeout;
  private nextClientId = 1;

  constructor(heartbeatIntervalMs = 25000) {
    this.heartbeatTimer = setInterval(() => {
      this.sendHeartbeat();
    }, heartbeatIntervalMs);
    this.heartbeatTimer.unref();
  }

  subscribe(channel: SseChannel, res: Response): () => void {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const client: SseClient = {
      id: `sse-${this.nextClientId++}`,
      channel,
      res,
    };

    let set = this.channels.get(channel);
    if (!set) {
      set = new Set();
      this.channels.set(channel, set);
    }
    set.add(client);

    this.writeEvent(client.res, 'connected', { ok: true, channel });

    const cleanup = (): void => {
      const channelSet = this.channels.get(channel);
      if (!channelSet) return;
      channelSet.delete(client);
      if (channelSet.size === 0) {
        this.channels.delete(channel);
      }
    };

    res.on('close', cleanup);
    res.on('error', cleanup);

    return cleanup;
  }

  private writeEvent(res: Response, eventName: string, data: unknown): void {
    if (res.writableEnded || res.destroyed) return;
    try {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Ignore write failures on disconnected sockets
    }
  }

  publish(channel: SseChannel, eventName: string, payload: unknown): void {
    const clients = this.channels.get(channel);
    if (!clients || clients.size === 0) return;

    const safePayload =
      channel === 'kitchen' ? sanitizeKitchenPayload(eventName, payload) : payload;

    for (const client of clients) {
      this.writeEvent(client.res, eventName, safePayload);
    }
  }

  broadcastOrderEvent(
    eventName: 'order:created' | 'order:updated',
    order: OrderWithItems,
  ): void {
    this.publish('manager', eventName, { order });
    this.publish(`customer:${order.sessionId}`, eventName, { order });
    this.publish('kitchen', eventName, { order: toKitchenOrderView(order) });
  }

  broadcastWaiterRequestEvent(
    eventName: 'waiter_request:created' | 'waiter_request:updated',
    request: WaiterRequestRecord,
  ): void {
    this.publish('manager', eventName, { request });
    this.publish('kitchen', eventName, { request });
    this.publish(`customer:${request.sessionId}`, eventName, { request });
  }

  broadcastBillUpdated(bill: BillRecord): void {
    this.publish('manager', 'bill:updated', { bill });
    this.publish(`customer:${bill.sessionId}`, 'bill:updated', { bill });
  }

  broadcastPaymentUpdated(payment: PaymentRecord, bill?: BillRecord): void {
    this.publish('manager', 'payment:updated', { payment, bill });
    this.publish(`customer:${payment.sessionId}`, 'payment:updated', { payment, bill });
  }

  private sendHeartbeat(): void {
    const timestamp = new Date().toISOString();
    for (const clients of this.channels.values()) {
      for (const client of clients) {
        this.writeEvent(client.res, 'ping', { timestamp });
      }
    }
  }

  close(): void {
    clearInterval(this.heartbeatTimer);
    for (const clients of this.channels.values()) {
      for (const client of clients) {
        try {
          if (!client.res.writableEnded) {
            client.res.end();
          }
        } catch {
          // Ignore close error
        }
      }
    }
    this.channels.clear();
  }
}
