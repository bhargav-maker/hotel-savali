import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  apiJson,
  getTableQrInfoFromDb,
  loginManager,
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

describe('Gate 2 Challenger Regression Tests — Payment & Bill Integrity', () => {
  let ctx: TestServerContext;

  beforeEach(async () => {
    ctx = await startTestServer();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('rejects confirming a superseded/failed payment and prevents settling a bill twice', async () => {
    const manager = await loginManager(ctx.baseUrl);
    const qrInfo = getTableQrInfoFromDb(ctx.appInstance, 'QR-05');
    const session = await verifyTableSession(ctx.baseUrl, qrInfo.qrToken);

    // Order ₹340 (Veg Fried Rice 170 x 2)
    const orderRes = await apiJson(ctx.baseUrl, '/api/customer/orders', {
      method: 'POST',
      token: session.sessionToken,
      json: { items: [{ menuItemId: 'item-rice-ka-maza-01', quantity: 2 }] },
    });
    assert.equal(orderRes.status, 201);

    // Customer initiates UPI payment P1, then switches to Cash P2 (P1 becomes 'failed')
    const p1Res = await apiJson<{ payment: { id: string; status: string } }>(
      ctx.baseUrl,
      '/api/customer/payments/initiate',
      {
        method: 'POST',
        token: session.sessionToken,
        json: { method: 'upi' },
      },
    );
    assert.equal(p1Res.status, 201);

    const p2Res = await apiJson<{ payment: { id: string; status: string; amount: number } }>(
      ctx.baseUrl,
      '/api/customer/payments/initiate',
      {
        method: 'POST',
        token: session.sessionToken,
        json: { method: 'cash' },
      },
    );
    assert.equal(p2Res.status, 201);
    assert.equal(p2Res.body.payment.status, 'cash_pending');

    // Bug 1a: Confirming superseded/failed P1 must be rejected (409), not return 200 & settle the bill
    const confirmSuperseded = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      `/api/manager/payments/${p1Res.body.payment.id}/confirm`,
      {
        method: 'PATCH',
        token: manager.token,
        json: { status: 'paid' },
      },
    );
    assert.equal(
      confirmSuperseded.status,
      409,
      `Expected 409 when confirming superseded/failed payment, got ${confirmSuperseded.status}`,
    );

    // Confirming active P2 succeeds and settles the bill
    const confirmP2 = await apiJson<{ bill: { status: string } }>(
      ctx.baseUrl,
      `/api/manager/payments/${p2Res.body.payment.id}/confirm`,
      {
        method: 'PATCH',
        token: manager.token,
        json: { status: 'cash_confirmed', receivedAmount: p2Res.body.payment.amount },
      },
    );
    assert.equal(confirmP2.status, 200);
    assert.equal(confirmP2.body.bill.status, 'settled');

    // Bug 1b: Re-confirming P2 (or another payment) on an already-settled bill must be rejected (409)
    const doubleConfirm = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      `/api/manager/payments/${p2Res.body.payment.id}/confirm`,
      {
        method: 'PATCH',
        token: manager.token,
        json: { status: 'cash_confirmed', receivedAmount: p2Res.body.payment.amount },
      },
    );
    assert.equal(
      doubleConfirm.status,
      409,
      `Expected 409 when confirming payment on already-settled bill, got ${doubleConfirm.status}`,
    );
  });

  it('rejects settling a bill via a stale payment whose amount no longer matches bill.totalAmount', async () => {
    const manager = await loginManager(ctx.baseUrl);
    const qrInfo = getTableQrInfoFromDb(ctx.appInstance, 'QR-06');
    const session = await verifyTableSession(ctx.baseUrl, qrInfo.qrToken);

    // Order 1: ₹340
    const order1 = await apiJson(ctx.baseUrl, '/api/customer/orders', {
      method: 'POST',
      token: session.sessionToken,
      json: { items: [{ menuItemId: 'item-rice-ka-maza-01', quantity: 2 }] },
    });
    assert.equal(order1.status, 201);

    // Customer initiates payment for ₹340
    const payRes = await apiJson<{ payment: { id: string; amount: number } }>(
      ctx.baseUrl,
      '/api/customer/payments/initiate',
      {
        method: 'POST',
        token: session.sessionToken,
        json: { method: 'upi' },
      },
    );
    assert.equal(payRes.status, 201);
    assert.equal(payRes.body.payment.amount, 340);

    // Customer adds Order 2 (+₹170) before payment is confirmed -> bill total is now ₹510
    const order2 = await apiJson<{ bill: { totalAmount: number } }>(
      ctx.baseUrl,
      '/api/customer/orders',
      {
        method: 'POST',
        token: session.sessionToken,
        json: { items: [{ menuItemId: 'item-rice-ka-maza-01', quantity: 1 }] },
      },
    );
    assert.equal(order2.status, 201);
    assert.equal(order2.body.bill.totalAmount, 510);

    // Bug 2: Confirming stale ₹340 payment must NOT mark a ₹510 bill as 'settled'
    const confirmStale = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      `/api/manager/payments/${payRes.body.payment.id}/confirm`,
      {
        method: 'PATCH',
        token: manager.token,
        json: { status: 'paid' },
      },
    );
    assert.equal(
      confirmStale.status,
      409,
      `Expected 409 when confirming stale ₹340 payment against ₹510 bill, got ${confirmStale.status}`,
    );
  });
});
