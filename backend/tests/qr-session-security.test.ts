import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { RESTAURANT_DEFAULT_COORDS } from '@savali/shared';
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

describe('QR, Session, Geofence & Ordering Security', () => {
  let ctx: TestServerContext;

  beforeEach(async () => {
    ctx = await startTestServer();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('identifies all 15 seeded tables QR-01..QR-15 and rejects fake, tampered, or malformed QR tokens', async () => {
    for (let i = 1; i <= 15; i++) {
      const code = `QR-${String(i).padStart(2, '0')}`;
      const info = getTableQrInfoFromDb(ctx.appInstance, code);
      const res = await apiJson<{
        table: { id: string; tableCode: string; tableNumber: number; label: string };
        restaurant: { gpsMode: string; geofenceRadiusMeters: number };
      }>(ctx.baseUrl, `/api/qr/${encodeURIComponent(info.qrToken)}/info`);
      assert.equal(res.status, 200);
      assert.equal(res.body.table.tableCode, code);
      assert.equal(res.body.table.tableNumber, i);
    }

    const q1 = getTableQrInfoFromDb(ctx.appInstance, 'QR-01');
    const parts = q1.qrToken.split('.');
    const tamperedSig = `${parts[0]}.${parts[1]}.tampered_signature_value`;
    const tamperedId = `fake-qr-id.${parts[1]}.${parts[2]}`;

    for (const badToken of [
      'invalid-malformed-token',
      tamperedSig,
      tamperedId,
      'aaa.bbb.cccccc',
    ]) {
      const infoRes = await apiJson<ErrorEnvelope>(
        ctx.baseUrl,
        `/api/qr/${encodeURIComponent(badToken)}/info`,
      );
      assert.equal(infoRes.status, 403);
      assert.equal(infoRes.body.error.code, 'QR_REVOKED_OR_INVALID');

      const verifyRes = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/sessions/verify', {
        method: 'POST',
        json: {
          qrToken: badToken,
          lat: RESTAURANT_DEFAULT_COORDS.lat,
          lng: RESTAURANT_DEFAULT_COORDS.lng,
          accuracyMeters: 10,
        },
      });
      assert.equal(verifyRes.status, 403);
      assert.equal(verifyRes.body.error.code, 'QR_REVOKED_OR_INVALID');
    }

    const shortTokenInfo = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      `/api/qr/${encodeURIComponent('a.b.c')}/info`,
    );
    assert.equal(shortTokenInfo.status, 403);
    assert.equal(shortTokenInfo.body.error.code, 'QR_REVOKED_OR_INVALID');

    const shortTokenVerify = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/sessions/verify', {
      method: 'POST',
      json: {
        qrToken: 'a.b.c',
        lat: RESTAURANT_DEFAULT_COORDS.lat,
        lng: RESTAURANT_DEFAULT_COORDS.lng,
      },
    });
    assert.equal(shortTokenVerify.status, 400);
    assert.equal(shortTokenVerify.body.error.code, 'VALIDATION_ERROR');
  });

  it('immediately invalidates old QR and active customer sessions mid-session when QR is rotated', async () => {
    const manager = await loginManager(ctx.baseUrl);
    const oldInfo = getTableQrInfoFromDb(ctx.appInstance, 'QR-02');
    const sessionData = await verifyTableSession(ctx.baseUrl, oldInfo.qrToken);

    // Mid-session request works before rotation
    const preRotate = await apiJson<{ session: { tableCode: string } }>(
      ctx.baseUrl,
      '/api/customer/session',
      { token: sessionData.sessionToken },
    );
    assert.equal(preRotate.status, 200);
    assert.equal(preRotate.body.session.tableCode, 'QR-02');

    // Manager rotates QR
    const rotateRes = await apiJson<{
      scanUrl: string;
      revokedCount: number;
      qrCode: { version: number; status: string };
    }>(ctx.baseUrl, `/api/manager/tables/${oldInfo.tableId}/rotate-qr`, {
      method: 'POST',
      token: manager.token,
    });
    assert.equal(rotateRes.status, 200);
    assert.equal(rotateRes.body.revokedCount, 1);
    assert.equal(rotateRes.body.qrCode.version, 2);

    // Old QR rejected on /info and /sessions/verify
    const oldInfoRes = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      `/api/qr/${encodeURIComponent(oldInfo.qrToken)}/info`,
    );
    assert.equal(oldInfoRes.status, 403);
    assert.equal(oldInfoRes.body.error.code, 'QR_REVOKED_OR_INVALID');

    // Active session using old QR is immediately blocked mid-session
    const midSessionMenu = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/customer/menu', {
      token: sessionData.sessionToken,
    });
    assert.equal(midSessionMenu.status, 403);
    assert.equal(midSessionMenu.body.error.code, 'QR_REVOKED_OR_INVALID');

    const midSessionOrder = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      '/api/customer/orders',
      {
        method: 'POST',
        token: sessionData.sessionToken,
        json: { items: [{ menuItemId: 'item-rice-ka-maza-01', quantity: 1 }] },
      },
    );
    assert.equal(midSessionOrder.status, 403);
    assert.equal(midSessionOrder.body.error.code, 'QR_REVOKED_OR_INVALID');

    // New QR works cleanly
    const newInfo = getTableQrInfoFromDb(ctx.appInstance, 'QR-02');
    assert.notEqual(newInfo.qrToken, oldInfo.qrToken);
    const newSession = await verifyTableSession(ctx.baseUrl, newInfo.qrToken);
    const okRes = await apiJson(ctx.baseUrl, '/api/customer/session', {
      token: newSession.sessionToken,
    });
    assert.equal(okRes.status, 200);
  });

  it('immediately blocks mid-session customer requests when a table is disabled', async () => {
    const manager = await loginManager(ctx.baseUrl);
    const info = getTableQrInfoFromDb(ctx.appInstance, 'QR-03');
    const sessionData = await verifyTableSession(ctx.baseUrl, info.qrToken);

    const disableRes = await apiJson(
      ctx.baseUrl,
      `/api/manager/tables/${info.tableId}`,
      {
        method: 'PATCH',
        token: manager.token,
        json: { isActive: false },
      },
    );
    assert.equal(disableRes.status, 200);

    const qrInfoRes = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      `/api/qr/${encodeURIComponent(info.qrToken)}/info`,
    );
    assert.equal(qrInfoRes.status, 403);
    assert.equal(qrInfoRes.body.error.code, 'TABLE_DISABLED');

    const midSessionRes = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      '/api/customer/session?lang=mr',
      { token: sessionData.sessionToken },
    );
    assert.equal(midSessionRes.status, 403);
    assert.equal(midSessionRes.body.error.code, 'TABLE_DISABLED');
    assert.equal(midSessionRes.body.error.message, midSessionRes.body.error.messageMr);
  });

  it('rejects expired sessions with 401 SESSION_EXPIRED', async () => {
    const info = getTableQrInfoFromDb(ctx.appInstance, 'QR-04');
    const sessionData = await verifyTableSession(ctx.baseUrl, info.qrToken);

    // Expire session in DB
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    ctx.appInstance.db
      .prepare(`UPDATE sessions SET expires_at = ? WHERE id = ?`)
      .run(pastIso, sessionData.session.id);

    const res = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/customer/menu', {
      token: sessionData.sessionToken,
    });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'SESSION_EXPIRED');

    // Also test missing/invalid bearer token
    const noAuth = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/customer/menu');
    assert.equal(noAuth.status, 401);
    assert.equal(noAuth.body.error.code, 'SESSION_EXPIRED');

    const badJwt = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/customer/menu', {
      token: 'not.a.valid.jwt',
    });
    assert.equal(badJwt.status, 401);
    assert.equal(badJwt.body.error.code, 'SESSION_EXPIRED');
  });

  it('enforces geofence mode (denies missing GPS, outside radius, and accuracy > 500m)', async () => {
    const manager = await loginManager(ctx.baseUrl);
    const info = getTableQrInfoFromDb(ctx.appInstance, 'QR-05');

    // Switch to strict geofence mode
    const settingsRes = await apiJson(ctx.baseUrl, '/api/manager/settings', {
      method: 'PATCH',
      token: manager.token,
      json: { gpsMode: 'geofence', geofenceRadiusMeters: 100 },
    });
    assert.equal(settingsRes.status, 200);

    // 1. Location denied / missing lat-lng
    const deniedRes = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/sessions/verify', {
      method: 'POST',
      json: { qrToken: info.qrToken },
    });
    assert.equal(deniedRes.status, 403);
    assert.equal(deniedRes.body.error.code, 'LOCATION_DENIED');

    // 2. Even with valid waiterPin, strict geofence mode rejects without valid GPS
    const pinIgnoredRes = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      '/api/sessions/verify',
      {
        method: 'POST',
        json: { qrToken: info.qrToken, waiterPin: info.waiterPin },
      },
    );
    assert.equal(pinIgnoredRes.status, 403);
    assert.equal(pinIgnoredRes.body.error.code, 'LOCATION_DENIED');

    // 3. Outside geofence (> 100m north)
    const outsideRes = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/sessions/verify', {
      method: 'POST',
      json: {
        qrToken: info.qrToken,
        lat: RESTAURANT_DEFAULT_COORDS.lat + 0.002,
        lng: RESTAURANT_DEFAULT_COORDS.lng,
        accuracyMeters: 15,
      },
    });
    assert.equal(outsideRes.status, 403);
    assert.equal(outsideRes.body.error.code, 'LOCATION_OUTSIDE');

    // 4. Extreme coarse GPS accuracy (> 500m) fails cleanly
    const coarseRes = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/sessions/verify', {
      method: 'POST',
      json: {
        qrToken: info.qrToken,
        lat: RESTAURANT_DEFAULT_COORDS.lat,
        lng: RESTAURANT_DEFAULT_COORDS.lng,
        accuracyMeters: 501,
      },
    });
    assert.equal(coarseRes.status, 403);
    assert.equal(coarseRes.body.error.code, 'LOCATION_OUTSIDE');
    assert.equal(coarseRes.body.error.details.reason, 'low_accuracy');

    // 5. Inside geofence with acceptable accuracy (<= 500m) succeeds
    const validRes = await verifyTableSession(ctx.baseUrl, info.qrToken, {
      lat: RESTAURANT_DEFAULT_COORDS.lat + 0.0002,
      lng: RESTAURANT_DEFAULT_COORDS.lng,
      accuracyMeters: 250,
    });
    assert.equal(validRes.session.verificationMethod, 'gps');
    assert.equal(validRes.session.tableCode, 'QR-05');
  });

  it('supports waiterPin fallback in geofence_or_pin mode, rejects wrong PIN, and triggers 429 cooldown after 5 failures', async () => {
    const info = getTableQrInfoFromDb(ctx.appInstance, 'QR-06');

    // Outside GPS without PIN fails
    const outsideRes = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/sessions/verify', {
      method: 'POST',
      json: {
        qrToken: info.qrToken,
        lat: RESTAURANT_DEFAULT_COORDS.lat + 0.01,
        lng: RESTAURANT_DEFAULT_COORDS.lng + 0.01,
        accuracyMeters: 20,
      },
    });
    assert.equal(outsideRes.status, 403);
    assert.equal(outsideRes.body.error.code, 'LOCATION_OUTSIDE');

    // Valid PIN succeeds even with outside GPS coordinates
    const pinSuccess = await verifyTableSession(ctx.baseUrl, info.qrToken, {
      lat: RESTAURANT_DEFAULT_COORDS.lat + 0.01,
      lng: RESTAURANT_DEFAULT_COORDS.lng + 0.01,
      waiterPin: info.waiterPin,
    });
    assert.equal(pinSuccess.session.verificationMethod, 'waiter_pin');

    // Test 5 wrong PIN attempts -> 5th attempt triggers 429 cooldown
    const wrongPin = info.waiterPin === '0000' ? '9999' : '0000';
    for (let attempt = 1; attempt <= 4; attempt++) {
      const failRes = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/sessions/verify', {
        method: 'POST',
        json: { qrToken: info.qrToken, waiterPin: wrongPin },
      });
      assert.equal(failRes.status, 401);
      assert.equal(failRes.body.error.code, 'INVALID_WAITER_PIN');
      assert.equal(failRes.body.error.details.attemptsRemaining, 5 - attempt);
    }

    const fifthFail = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/sessions/verify', {
      method: 'POST',
      json: { qrToken: info.qrToken, waiterPin: wrongPin },
    });
    assert.equal(fifthFail.status, 429);
    assert.equal(fifthFail.body.error.code, 'RATE_LIMITED');
    assert.equal(fifthFail.body.error.details.reason, 'pin_cooldown');
    assert.ok(fifthFail.headers.get('retry-after'));

    // Even the correct PIN is blocked during cooldown
    const blockedGoodPin = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      '/api/sessions/verify',
      {
        method: 'POST',
        json: { qrToken: info.qrToken, waiterPin: info.waiterPin },
      },
    );
    assert.equal(blockedGoodPin.status, 429);
    assert.equal(blockedGoodPin.body.error.code, 'RATE_LIMITED');
  });

  it('supports pin_only, disabled_for_testing GPS modes, and Turnstile fallback/enforcement', async () => {
    const manager = await loginManager(ctx.baseUrl);
    const info = getTableQrInfoFromDb(ctx.appInstance, 'QR-07');

    // pin_only mode
    await apiJson(ctx.baseUrl, '/api/manager/settings', {
      method: 'PATCH',
      token: manager.token,
      json: { gpsMode: 'pin_only' },
    });
    const gpsOnlyInPinMode = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      '/api/sessions/verify',
      {
        method: 'POST',
        json: {
          qrToken: info.qrToken,
          lat: RESTAURANT_DEFAULT_COORDS.lat,
          lng: RESTAURANT_DEFAULT_COORDS.lng,
        },
      },
    );
    assert.equal(gpsOnlyInPinMode.status, 401);
    assert.equal(gpsOnlyInPinMode.body.error.code, 'INVALID_WAITER_PIN');

    const pinModeOk = await verifyTableSession(ctx.baseUrl, info.qrToken, {
      waiterPin: info.waiterPin,
    });
    assert.equal(pinModeOk.session.verificationMethod, 'waiter_pin');

    // disabled_for_testing mode + turnstileEnabled=true without TURNSTILE_SECRET_KEY bypasses gracefully
    await apiJson(ctx.baseUrl, '/api/manager/settings', {
      method: 'PATCH',
      token: manager.token,
      json: { gpsMode: 'disabled_for_testing', turnstileEnabled: true },
    });
    const testModeRes = await apiJson<{
      sessionToken: string;
      session: { verificationMethod: string };
      turnstileBypassed: boolean;
    }>(ctx.baseUrl, '/api/sessions/verify', {
      method: 'POST',
      json: { qrToken: info.qrToken },
    });
    assert.equal(testModeRes.status, 200);
    assert.equal(testModeRes.body.session.verificationMethod, 'disabled_for_testing');
    assert.equal(testModeRes.body.turnstileBypassed, true);
  });

  it('enforces Turnstile token requirement when TURNSTILE_SECRET_KEY is configured and turnstileEnabled is true', async () => {
    const guardedCtx = await startTestServer({
      envOverrides: { TURNSTILE_SECRET_KEY: 'dummy-turnstile-secret' },
    });
    try {
      const manager = await loginManager(guardedCtx.baseUrl);
      await apiJson(guardedCtx.baseUrl, '/api/manager/settings', {
        method: 'PATCH',
        token: manager.token,
        json: { turnstileEnabled: true },
      });

      const info = getTableQrInfoFromDb(guardedCtx.appInstance, 'QR-01');
      const missingTokenRes = await apiJson<ErrorEnvelope>(
        guardedCtx.baseUrl,
        '/api/sessions/verify',
        {
          method: 'POST',
          json: {
            qrToken: info.qrToken,
            lat: RESTAURANT_DEFAULT_COORDS.lat,
            lng: RESTAURANT_DEFAULT_COORDS.lng,
          },
        },
      );
      assert.equal(missingTokenRes.status, 403);
      assert.equal(missingTokenRes.body.error.code, 'TURNSTILE_FAILED');
    } finally {
      await guardedCtx.close();
    }
  });

  it('ignores client-supplied tableId/prices/totals, blocks unavailable items (409), and enforces idempotencyKey', async () => {
    const manager = await loginManager(ctx.baseUrl);
    const info1 = getTableQrInfoFromDb(ctx.appInstance, 'QR-08');
    const info2 = getTableQrInfoFromDb(ctx.appInstance, 'QR-09');
    const session1 = await verifyTableSession(ctx.baseUrl, info1.qrToken);

    // Attempt to tamper tableId, price, unitPrice, subtotal, totalAmount in order request
    // item-rice-ka-maza-01 = व्हेज फ्राईड राईस (₹170), item-roti-naan-03 = तंदुरी रोटी (₹15)
    const createRes = await apiJson<{
      order: {
        id: string;
        orderNumber: string;
        tableId: string;
        tableCode: string;
        subtotal: number;
        totalAmount: number;
        items: Array<{ menuItemId: string; unitPrice: number; quantity: number; lineTotal: number }>;
      };
      bill: { subtotal: number; totalAmount: number };
    }>(ctx.baseUrl, '/api/customer/orders', {
      method: 'POST',
      token: session1.sessionToken,
      json: {
        tableId: info2.tableId,
        subtotal: 1,
        totalAmount: 1,
        idempotencyKey: 'order-retry-key-001',
        items: [
          {
            menuItemId: 'item-rice-ka-maza-01',
            quantity: 2,
            price: 1,
            unitPrice: 1,
            notes: 'Less spicy',
          },
          {
            menuItemId: 'item-roti-naan-03',
            quantity: 4,
            price: 0.01,
          },
        ],
        notes: 'Serve hot',
      },
    });

    assert.equal(createRes.status, 201);
    // Bound to QR-08 session table, NOT tampered QR-09 tableId
    assert.equal(createRes.body.order.tableId, info1.tableId);
    assert.equal(createRes.body.order.tableCode, 'QR-08');
    // Server-side DB pricing: 2 * 170 + 4 * 15 = 340 + 60 = 400
    assert.equal(createRes.body.order.subtotal, 400);
    assert.equal(createRes.body.order.totalAmount, 400);
    assert.equal(createRes.body.bill.totalAmount, 400);
    assert.equal(createRes.body.order.items[0].unitPrice, 170);
    assert.equal(createRes.body.order.items[1].unitPrice, 15);

    // Retry with same idempotencyKey -> returns 200 with exact same order, no duplicate created
    const retryRes = await apiJson<{
      order: { id: string; orderNumber: string; totalAmount: number };
      bill: { totalAmount: number };
    }>(ctx.baseUrl, '/api/customer/orders', {
      method: 'POST',
      token: session1.sessionToken,
      json: {
        idempotencyKey: 'order-retry-key-001',
        items: [{ menuItemId: 'item-rice-ka-maza-01', quantity: 2 }],
      },
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.body.order.id, createRes.body.order.id);
    assert.equal(retryRes.body.order.orderNumber, createRes.body.order.orderNumber);
    assert.equal(retryRes.body.bill.totalAmount, 400);

    // Mark an item unavailable -> ordering it returns 409 ITEM_UNAVAILABLE
    await apiJson(ctx.baseUrl, '/api/manager/items/item-rice-ka-maza-02', {
      method: 'PATCH',
      token: manager.token,
      json: { isAvailable: false },
    });

    const unavailRes = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      '/api/customer/orders',
      {
        method: 'POST',
        token: session1.sessionToken,
        json: { items: [{ menuItemId: 'item-rice-ka-maza-02', quantity: 1 }] },
      },
    );
    assert.equal(unavailRes.status, 409);
    assert.equal(unavailRes.body.error.code, 'ITEM_UNAVAILABLE');
  });

  it('returns clean JSON error envelope without stack traces on malformed JSON or unmatched routes', async () => {
    const badJsonRes = await fetch(`${ctx.baseUrl}/api/sessions/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"qrToken": ',
    });
    assert.equal(badJsonRes.status, 400);
    const body = (await badJsonRes.json()) as ErrorEnvelope;
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(JSON.stringify(body).includes('SyntaxError'), false);
    assert.equal(JSON.stringify(body).includes('node_modules'), false);

    const notFoundRes = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/nonexistent-path');
    assert.equal(notFoundRes.status, 404);
    assert.equal(notFoundRes.body.error.code, 'NOT_FOUND');
  });
});
