import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  apiJson,
  getTableQrInfoFromDb,
  loginKitchen,
  loginManager,
  SseCollector,
  startTestServer,
  verifyTableSession,
  type TestServerContext,
} from './helpers/testServer.js';

interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    messageMr: string;
    messageEn: string;
    details: Record<string, unknown>;
  };
}

const FORBIDDEN_KITCHEN_KEYS = [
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
];

function assertNoFinancialFields(obj: unknown, contextLabel: string): void {
  const serialized = JSON.stringify(obj);
  for (const key of FORBIDDEN_KITCHEN_KEYS) {
    assert.equal(
      serialized.includes(`"${key}"`),
      false,
      `Kitchen payload (${contextLabel}) must NEVER expose "${key}": ${serialized}`,
    );
  }
}

describe('Kitchen, Waiter Requests, Billing, Payments & Role Isolation', () => {
  let ctx: TestServerContext;

  beforeEach(async () => {
    ctx = await startTestServer();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('authenticates Kitchen PIN 2026, rejects invalid PIN, and isolates Kitchen from Manager & financial data', async () => {
    const badPinRes = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/auth/kitchen/login', {
      method: 'POST',
      json: { pin: '9999' },
    });
    assert.equal(badPinRes.status, 401);
    assert.equal(badPinRes.body.error.code, 'UNAUTHORIZED');

    const kitchen = await loginKitchen(ctx.baseUrl, '2026');
    assert.equal(kitchen.user.role, 'kitchen');

    const meRes = await apiJson<{ user: { role: string } }>(ctx.baseUrl, '/api/auth/me', {
      token: kitchen.token,
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.role, 'kitchen');

    // Kitchen token calling any /api/manager/* route returns 403 Forbidden
    const managerEndpoints: Array<{ method: string; path: string }> = [
      { method: 'GET', path: '/api/manager/analytics' },
      { method: 'GET', path: '/api/manager/orders' },
      { method: 'GET', path: '/api/manager/bills' },
      { method: 'GET', path: '/api/manager/settings' },
      { method: 'GET', path: '/api/manager/tables' },
      { method: 'GET', path: '/api/manager/export/excel' },
    ];
    for (const ep of managerEndpoints) {
      const res = await apiJson<ErrorEnvelope>(ctx.baseUrl, ep.path, {
        method: ep.method,
        token: kitchen.token,
      });
      assert.equal(res.status, 403, `Expected 403 for kitchen on ${ep.path}`);
      assert.equal(res.body.error.code, 'FORBIDDEN');
    }

    // Customer session token rejected on staff endpoints
    const qrInfo = getTableQrInfoFromDb(ctx.appInstance, 'QR-01');
    const customer = await verifyTableSession(ctx.baseUrl, qrInfo.qrToken);
    const custOnKitchen = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/kitchen/orders', {
      token: customer.sessionToken,
    });
    assert.equal(custOnKitchen.status, 401);

    const custOnManager = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      '/api/manager/analytics',
      { token: customer.sessionToken },
    );
    assert.equal(custOnManager.status, 401);
  });

  it('strips all prices/totals from GET /api/kitchen/orders and SSE events, and enforces order lifecycle transitions', async () => {
    const kitchen = await loginKitchen(ctx.baseUrl);
    const qrInfo = getTableQrInfoFromDb(ctx.appInstance, 'QR-10');
    const session = await verifyTableSession(ctx.baseUrl, qrInfo.qrToken);

    // Connect SSE streams for kitchen, manager, and customer
    const kitchenSse = new SseCollector(
      `${ctx.baseUrl}/api/kitchen/events?token=${encodeURIComponent(kitchen.token)}`,
    );
    const customerSse = new SseCollector(
      `${ctx.baseUrl}/api/customer/events?token=${encodeURIComponent(session.sessionToken)}`,
    );
    await kitchenSse.waitForConnected();
    await customerSse.waitForConnected();

    try {
      // Customer places order
      const orderRes = await apiJson<{
        order: { id: string; orderNumber: string; status: string; totalAmount: number };
      }>(ctx.baseUrl, '/api/customer/orders', {
        method: 'POST',
        token: session.sessionToken,
        json: {
          items: [
            { menuItemId: 'item-veg-ka-tadka-14', quantity: 2, notes: 'Jain / No garlic' },
          ],
          notes: 'Bring quickly',
        },
      });
      assert.equal(orderRes.status, 201);
      const orderId = orderRes.body.order.id;

      // Kitchen SSE receives order:created without any financial fields
      const kitchenCreatedEvt = await kitchenSse.waitForEvent(
        (e) => e.event === 'order:created',
      );
      assertNoFinancialFields(kitchenCreatedEvt.data, 'SSE order:created');

      // GET /api/kitchen/orders returns order without financial fields
      const kOrdersRes = await apiJson<{ orders: Array<{ id: string; status: string }> }>(
        ctx.baseUrl,
        '/api/kitchen/orders',
        { token: kitchen.token },
      );
      assert.equal(kOrdersRes.status, 200);
      assert.equal(kOrdersRes.body.orders.length, 1);
      assertNoFinancialFields(kOrdersRes.body, 'GET /api/kitchen/orders');

      // Valid lifecycle: new -> accepted -> preparing -> ready -> served
      for (const nextStatus of ['accepted', 'preparing', 'ready', 'served'] as const) {
        const patchRes = await apiJson<{ order: { id: string; status: string } }>(
          ctx.baseUrl,
          `/api/kitchen/orders/${orderId}/status`,
          {
            method: 'PATCH',
            token: kitchen.token,
            json: { status: nextStatus },
          },
        );
        assert.equal(patchRes.status, 200);
        assert.equal(patchRes.body.order.status, nextStatus);
        assertNoFinancialFields(patchRes.body, `PATCH status ${nextStatus}`);
      }

      // Customer SSE received update events
      const custUpdatedEvt = await customerSse.waitForEvent(
        (e) => e.event === 'order:updated',
      );
      assert.ok(custUpdatedEvt);

      // Invalid transition from terminal 'served' state -> 409 INVALID_TRANSITION
      const invalidFromServed = await apiJson<ErrorEnvelope>(
        ctx.baseUrl,
        `/api/kitchen/orders/${orderId}/status`,
        {
          method: 'PATCH',
          token: kitchen.token,
          json: { status: 'preparing' },
        },
      );
      assert.equal(invalidFromServed.status, 409);
      assert.equal(invalidFromServed.body.error.code, 'INVALID_TRANSITION');

      // Second order rejected directly from 'new'
      const order2Res = await apiJson<{ order: { id: string } }>(
        ctx.baseUrl,
        '/api/customer/orders',
        {
          method: 'POST',
          token: session.sessionToken,
          json: { items: [{ menuItemId: 'item-snacks-01', quantity: 1 }] },
        },
      );
      const order2Id = order2Res.body.order.id;

      // Invalid skip transition: new -> served
      const invalidSkip = await apiJson<ErrorEnvelope>(
        ctx.baseUrl,
        `/api/kitchen/orders/${order2Id}/status`,
        {
          method: 'PATCH',
          token: kitchen.token,
          json: { status: 'served' },
        },
      );
      assert.equal(invalidSkip.status, 409);
      assert.equal(invalidSkip.body.error.code, 'INVALID_TRANSITION');

      // Valid reject: new -> rejected
      const rejectRes = await apiJson<{ order: { status: string } }>(
        ctx.baseUrl,
        `/api/kitchen/orders/${order2Id}/status`,
        {
          method: 'PATCH',
          token: kitchen.token,
          json: { status: 'rejected' },
        },
      );
      assert.equal(rejectRes.status, 200);
      assert.equal(rejectRes.body.order.status, 'rejected');
    } finally {
      await kitchenSse.close();
      await customerSse.close();
    }
  });

  it('supports customer waiter requests (call_waiter & request_bill) and kitchen/manager handling', async () => {
    const kitchen = await loginKitchen(ctx.baseUrl);
    const manager = await loginManager(ctx.baseUrl);
    const qrInfo = getTableQrInfoFromDb(ctx.appInstance, 'QR-11');
    const session = await verifyTableSession(ctx.baseUrl, qrInfo.qrToken);

    const callRes = await apiJson<{ request: { id: string; type: string; status: string } }>(
      ctx.baseUrl,
      '/api/customer/waiter-requests',
      {
        method: 'POST',
        token: session.sessionToken,
        json: { type: 'call_waiter', note: 'Need extra plates' },
      },
    );
    assert.equal(callRes.status, 201);
    assert.equal(callRes.body.request.type, 'call_waiter');
    assert.equal(callRes.body.request.status, 'pending');

    const billReqRes = await apiJson<{ request: { id: string; type: string; status: string } }>(
      ctx.baseUrl,
      '/api/customer/waiter-requests',
      {
        method: 'POST',
        token: session.sessionToken,
        json: { type: 'request_bill', note: 'Paying by cash' },
      },
    );
    assert.equal(billReqRes.status, 201);
    assert.equal(billReqRes.body.request.type, 'request_bill');

    // Kitchen sees both pending requests
    const kList = await apiJson<{ requests: Array<{ id: string; status: string }> }>(
      ctx.baseUrl,
      '/api/kitchen/waiter-requests?status=pending',
      { token: kitchen.token },
    );
    assert.equal(kList.status, 200);
    assert.equal(kList.body.requests.length, 2);

    // Kitchen handles call_waiter
    const kHandle = await apiJson<{
      request: { id: string; status: string; handledBy: string; handledAt: string };
    }>(ctx.baseUrl, `/api/kitchen/waiter-requests/${callRes.body.request.id}/handle`, {
      method: 'PATCH',
      token: kitchen.token,
    });
    assert.equal(kHandle.status, 200);
    assert.equal(kHandle.body.request.status, 'handled');
    assert.ok(kHandle.body.request.handledBy);
    assert.ok(kHandle.body.request.handledAt);

    // Manager handles request_bill
    const mHandle = await apiJson<{ request: { status: string } }>(
      ctx.baseUrl,
      `/api/manager/waiter-requests/${billReqRes.body.request.id}/handle`,
      {
        method: 'PATCH',
        token: manager.token,
      },
    );
    assert.equal(mHandle.status, 200);
    assert.equal(mHandle.body.request.status, 'handled');

    // Customer sees both handled
    const custList = await apiJson<{ requests: Array<{ status: string }> }>(
      ctx.baseUrl,
      '/api/customer/waiter-requests',
      { token: session.sessionToken },
    );
    assert.equal(custList.status, 200);
    assert.equal(custList.body.requests.every((r) => r.status === 'handled'), true);
  });

  it('computes server-side bill/GST/pre-tax discount, enforces payment state independence, supersedes retries, and blocks post-settlement orders', async () => {
    const manager = await loginManager(ctx.baseUrl);
    const kitchen = await loginKitchen(ctx.baseUrl);

    // Configure 5% GST and merchant UPI ID
    await apiJson(ctx.baseUrl, '/api/manager/settings', {
      method: 'PATCH',
      token: manager.token,
      json: {
        gstPercent: 5,
        upiId: 'savali@okaxis',
        upiName: 'Hotel Savali Pure Veg',
      },
    });

    const qrInfo = getTableQrInfoFromDb(ctx.appInstance, 'QR-12');
    const session = await verifyTableSession(ctx.baseUrl, qrInfo.qrToken);

    // Order 1: व्हेज फ्राईड राईस (170 x 2 = 340) + मसाला पापड (30 x 2 = 60) => subtotal 400
    const order1 = await apiJson<{ order: { id: string } }>(
      ctx.baseUrl,
      '/api/customer/orders',
      {
        method: 'POST',
        token: session.sessionToken,
        json: {
          items: [
            { menuItemId: 'item-rice-ka-maza-01', quantity: 2 },
            { menuItemId: 'item-snacks-01', quantity: 2 },
          ],
        },
      },
    );
    assert.equal(order1.status, 201);

    // Order 2: टोमॅटो सुप (100 x 1 = 100), then rejected by kitchen -> excluded from bill!
    const order2 = await apiJson<{ order: { id: string } }>(
      ctx.baseUrl,
      '/api/customer/orders',
      {
        method: 'POST',
        token: session.sessionToken,
        json: { items: [{ menuItemId: 'item-soups-01', quantity: 1 }] },
      },
    );
    assert.equal(order2.status, 201);
    await apiJson(ctx.baseUrl, `/api/kitchen/orders/${order2.body.order.id}/status`, {
      method: 'PATCH',
      token: kitchen.token,
      json: { status: 'rejected' },
    });

    // Check bill before discount: subtotal 400, 5% GST = 20, total = 420
    const billBefore = await apiJson<{
      bill: {
        id: string;
        subtotal: number;
        taxPercent: number;
        taxAmount: number;
        discountAmount: number;
        totalAmount: number;
        status: string;
      };
      upiUri: string | null;
    }>(ctx.baseUrl, '/api/customer/bill', { token: session.sessionToken });
    assert.equal(billBefore.status, 200);
    assert.equal(billBefore.body.bill.subtotal, 400);
    assert.equal(billBefore.body.bill.taxPercent, 5);
    assert.equal(billBefore.body.bill.taxAmount, 20);
    assert.equal(billBefore.body.bill.totalAmount, 420);
    assert.ok(billBefore.body.upiUri?.startsWith('upi://pay?'));

    // Manager discount > subtotal rejected with 400
    const badDisc = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      `/api/manager/bills/${billBefore.body.bill.id}/discount`,
      {
        method: 'PATCH',
        token: manager.token,
        json: { discountAmount: 500 },
      },
    );
    assert.equal(badDisc.status, 400);

    // Manager applies ₹100 pre-tax discount -> taxable 300, 5% GST = 15, total = 315
    const goodDisc = await apiJson<{
      bill: { subtotal: number; discountAmount: number; taxAmount: number; totalAmount: number };
    }>(ctx.baseUrl, `/api/manager/bills/${billBefore.body.bill.id}/discount`, {
      method: 'PATCH',
      token: manager.token,
      json: { discountAmount: 100 },
    });
    assert.equal(goodDisc.status, 200);
    assert.equal(goodDisc.body.bill.discountAmount, 100);
    assert.equal(goodDisc.body.bill.taxAmount, 15);
    assert.equal(goodDisc.body.bill.totalAmount, 315);

    // Customer initiates UPI -> status MUST be 'pending' (never 'paid')
    const upiInit = await apiJson<{
      payment: { id: string; method: string; status: string; amount: number };
      bill: { status: string };
      upiUri: string | null;
    }>(ctx.baseUrl, '/api/customer/payments/initiate', {
      method: 'POST',
      token: session.sessionToken,
      json: { method: 'upi', utrReference: 'UTR123456' },
    });
    assert.equal(upiInit.status, 201);
    assert.equal(upiInit.body.payment.status, 'pending');
    assert.equal(upiInit.body.payment.amount, 315);
    assert.equal(upiInit.body.bill.status, 'open');
    assert.ok(upiInit.body.upiUri?.includes('am=315.00'));

    // Customer initiates Cash -> supersedes prior 'pending' UPI row to 'failed', creates 'cash_pending'
    const cashInit = await apiJson<{
      payment: { id: string; method: string; status: string; amount: number };
      bill: { status: string };
      upiUri: string | null;
    }>(ctx.baseUrl, '/api/customer/payments/initiate', {
      method: 'POST',
      token: session.sessionToken,
      json: { method: 'cash' },
    });
    assert.equal(cashInit.status, 201);
    assert.equal(cashInit.body.payment.method, 'cash');
    assert.equal(cashInit.body.payment.status, 'cash_pending');
    assert.equal(cashInit.body.bill.status, 'open');
    assert.equal(cashInit.body.upiUri, null);

    // Verify prior UPI payment was marked 'failed' (superseded)
    const billAfterSwitch = await apiJson<{
      payments: Array<{ id: string; method: string; status: string; note: string }>;
    }>(ctx.baseUrl, '/api/customer/bill', { token: session.sessionToken });
    const superseded = billAfterSwitch.body.payments.find(
      (p) => p.id === upiInit.body.payment.id,
    );
    assert.equal(superseded?.status, 'failed');
    assert.ok(superseded?.note.includes('Superseded'));

    // Order status remains independent of payment initiation (still 'new')
    const custOrders = await apiJson<{ orders: Array<{ id: string; status: string }> }>(
      ctx.baseUrl,
      '/api/customer/orders',
      { token: session.sessionToken },
    );
    const o1 = custOrders.body.orders.find((o) => o.id === order1.body.order.id);
    assert.equal(o1?.status, 'new');

    // Manager cash confirmation with insufficient cash (< 315) fails with 400
    const shortCash = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      `/api/manager/payments/${cashInit.body.payment.id}/confirm`,
      {
        method: 'PATCH',
        token: manager.token,
        json: { status: 'cash_confirmed', receivedAmount: 300 },
      },
    );
    assert.equal(shortCash.status, 400);

    // Manager confirms cash with ₹500 -> changeReturned = 185, bill becomes 'settled'
    const confirmCash = await apiJson<{
      payment: {
        status: string;
        receivedAmount: number;
        changeReturned: number;
        confirmedBy: string;
        confirmedAt: string;
      };
      bill: { status: string };
    }>(ctx.baseUrl, `/api/manager/payments/${cashInit.body.payment.id}/confirm`, {
      method: 'PATCH',
      token: manager.token,
      json: { status: 'cash_confirmed', receivedAmount: 500, note: 'Paid at counter' },
    });
    assert.equal(confirmCash.status, 200);
    assert.equal(confirmCash.body.payment.status, 'cash_confirmed');
    assert.equal(confirmCash.body.payment.receivedAmount, 500);
    assert.equal(confirmCash.body.payment.changeReturned, 185);
    assert.ok(confirmCash.body.payment.confirmedBy);
    assert.ok(confirmCash.body.payment.confirmedAt);
    assert.equal(confirmCash.body.bill.status, 'settled');

    // Placing a new order after bill settled returns 409 BILL_ALREADY_SETTLED
    const postSettleOrder = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      '/api/customer/orders',
      {
        method: 'POST',
        token: session.sessionToken,
        json: { items: [{ menuItemId: 'item-water-01', quantity: 1 }] },
      },
    );
    assert.equal(postSettleOrder.status, 409);
    assert.equal(postSettleOrder.body.error.code, 'BILL_ALREADY_SETTLED');

    // Re-initiating payment after bill settled returns 409 BILL_ALREADY_SETTLED
    const postSettlePay = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      '/api/customer/payments/initiate',
      {
        method: 'POST',
        token: session.sessionToken,
        json: { method: 'upi' },
      },
    );
    assert.equal(postSettlePay.status, 409);
    assert.equal(postSettlePay.body.error.code, 'BILL_ALREADY_SETTLED');
  });
});
