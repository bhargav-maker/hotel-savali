import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import type { NextFunction, Request, Response } from 'express';
import { createSafeLoggerMiddleware } from '../src/middleware/auth.js';
import {
  apiJson,
  getTableQrInfoFromDb,
  loginKitchen,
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

describe('Manager CRUD, Uploads, QR Sheet, Analytics, Excel Export & Rate Limiting', () => {
  let ctx: TestServerContext;

  beforeEach(async () => {
    ctx = await startTestServer();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('authenticates manager email/password and returns 501 GOOGLE_OAUTH_NOT_CONFIGURED when Google OAuth is unconfigured', async () => {
    const badLogin = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/auth/manager/login', {
      method: 'POST',
      json: { email: 'manager@hotelsavali.in', password: 'WrongPassword!' },
    });
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.body.error.code, 'UNAUTHORIZED');

    const mgr = await loginManager(ctx.baseUrl);
    assert.equal(mgr.user.role, 'manager');
    assert.equal(mgr.user.email, 'manager@hotelsavali.in');

    const googleRes = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/auth/manager/google', {
      method: 'POST',
      json: { credential: 'dummy-google-id-token-123456' },
    });
    assert.equal(googleRes.status, 501);
    assert.equal(googleRes.body.error.code, 'GOOGLE_OAUTH_NOT_CONFIGURED');
  });

  it('manages categories, reorders them, blocks deleting non-empty category (409), and preserves historical order snapshots on item edit/soft-delete', async () => {
    const mgr = await loginManager(ctx.baseUrl);

    // 1. Create a new category
    const catRes = await apiJson<{ category: { id: string; nameMr: string; nameEn: string } }>(
      ctx.baseUrl,
      '/api/manager/categories',
      {
        method: 'POST',
        token: mgr.token,
        json: {
          nameMr: 'स्पेशल थाली',
          nameEn: 'Special Thali',
          descriptionMr: 'घरगुती थाळी',
          descriptionEn: 'Homestyle thali',
        },
      },
    );
    assert.equal(catRes.status, 201);
    const catId = catRes.body.category.id;

    // 2. Update category
    const patchCat = await apiJson<{ category: { nameEn: string } }>(
      ctx.baseUrl,
      `/api/manager/categories/${catId}`,
      {
        method: 'PATCH',
        token: mgr.token,
        json: { nameEn: 'Savali Special Thali' },
      },
    );
    assert.equal(patchCat.status, 200);
    assert.equal(patchCat.body.category.nameEn, 'Savali Special Thali');

    // 3. Reorder categories (put new category first)
    const menuRes = await apiJson<{ categories: Array<{ id: string }> }>(
      ctx.baseUrl,
      '/api/manager/menu',
      { token: mgr.token },
    );
    const allCatIds = menuRes.body.categories.map((c) => c.id).filter((id) => id !== catId);
    const reorderRes = await apiJson<{ categories: Array<{ id: string; sortOrder: number }> }>(
      ctx.baseUrl,
      '/api/manager/categories/reorder',
      {
        method: 'PUT',
        token: mgr.token,
        json: { categoryIds: [catId, ...allCatIds] },
      },
    );
    assert.equal(reorderRes.status, 200);
    assert.equal(reorderRes.body.categories[0].id, catId);
    assert.equal(reorderRes.body.categories[0].sortOrder, 1);

    // 4. Create an item in the new category
    const itemRes = await apiJson<{
      item: { id: string; nameMr: string; nameEn: string; price: number };
    }>(ctx.baseUrl, '/api/manager/items', {
      method: 'POST',
      token: mgr.token,
      json: {
        categoryId: catId,
        nameMr: 'सावली महाथाळी',
        nameEn: 'Savali Mahathali',
        price: 280,
        isAvailable: true,
        needsPriceReview: false,
      },
    });
    assert.equal(itemRes.status, 201);
    const itemId = itemRes.body.item.id;

    // 5. Deleting non-empty category returns 409 CATEGORY_HAS_ITEMS
    const delBlocked = await apiJson<ErrorEnvelope>(
      ctx.baseUrl,
      `/api/manager/categories/${catId}`,
      { method: 'DELETE', token: mgr.token },
    );
    assert.equal(delBlocked.status, 409);
    assert.equal(delBlocked.body.error.code, 'CATEGORY_HAS_ITEMS');

    // 6. Customer orders the item at ₹280
    const qrInfo = getTableQrInfoFromDb(ctx.appInstance, 'QR-01');
    const session = await verifyTableSession(ctx.baseUrl, qrInfo.qrToken);
    const orderRes = await apiJson<{
      order: {
        id: string;
        items: Array<{ itemNameEn: string; unitPrice: number; lineTotal: number }>;
      };
    }>(ctx.baseUrl, '/api/customer/orders', {
      method: 'POST',
      token: session.sessionToken,
      json: { items: [{ menuItemId: itemId, quantity: 2 }] },
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.body.order.items[0].unitPrice, 280);
    assert.equal(orderRes.body.order.items[0].lineTotal, 560);

    // 7. Manager updates item price to 350 and name, then soft-deletes item
    await apiJson(ctx.baseUrl, `/api/manager/items/${itemId}`, {
      method: 'PATCH',
      token: mgr.token,
      json: { price: 350, nameEn: 'Renamed Thali' },
    });
    const delItem = await apiJson<{ deleted: boolean }>(
      ctx.baseUrl,
      `/api/manager/items/${itemId}`,
      { method: 'DELETE', token: mgr.token },
    );
    assert.equal(delItem.status, 200);
    assert.equal(delItem.body.deleted, true);

    // 8. Category can now be deleted cleanly
    const delCat = await apiJson<{ deleted: boolean }>(
      ctx.baseUrl,
      `/api/manager/categories/${catId}`,
      { method: 'DELETE', token: mgr.token },
    );
    assert.equal(delCat.status, 200);
    assert.equal(delCat.body.deleted, true);

    // 9. Historical order snapshot preserves original name & ₹280 price!
    const mgrOrders = await apiJson<{
      orders: Array<{
        id: string;
        subtotal: number;
        items: Array<{ itemNameEn: string; unitPrice: number; lineTotal: number }>;
      }>;
    }>(ctx.baseUrl, '/api/manager/orders', { token: mgr.token });
    const historical = mgrOrders.body.orders.find((o) => o.id === orderRes.body.order.id);
    assert.ok(historical);
    assert.equal(historical.subtotal, 560);
    assert.equal(historical.items[0].itemNameEn, 'Savali Mahathali');
    assert.equal(historical.items[0].unitPrice, 280);
  });

  it('validates image upload MIME & size and serves uploaded files from /uploads/*', async () => {
    const mgr = await loginManager(ctx.baseUrl);
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );

    // Valid PNG upload
    const uploadRes = await apiJson<{ url: string; storage: string }>(
      ctx.baseUrl,
      '/api/manager/uploads',
      {
        method: 'POST',
        token: mgr.token,
        json: {
          filename: 'dish.png',
          mimeType: 'image/png',
          dataBase64: `data:image/png;base64,${pngBytes.toString('base64')}`,
        },
      },
    );
    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.body.storage, 'local');
    assert.match(uploadRes.body.url, /^\/uploads\/[a-f0-9-]+\.png$/);

    // Fetch uploaded file over HTTP
    const staticRes = await fetch(`${ctx.baseUrl}${uploadRes.body.url}`);
    assert.equal(staticRes.status, 200);
    const fetchedBuf = Buffer.from(await staticRes.arrayBuffer());
    assert.equal(Buffer.compare(fetchedBuf, pngBytes), 0);

    // Reject disallowed MIME type
    const badMime = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/manager/uploads', {
      method: 'POST',
      token: mgr.token,
      json: {
        filename: 'evil.svg',
        mimeType: 'image/svg+xml',
        dataBase64: Buffer.from('<svg></svg>').toString('base64'),
      },
    });
    assert.equal(badMime.status, 400);

    // Reject decoded payload > 2 MB
    const oversized = Buffer.alloc(2 * 1024 * 1024 + 64, 1).toString('base64');
    const badSize = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/manager/uploads', {
      method: 'POST',
      token: mgr.token,
      json: {
        filename: 'huge.png',
        mimeType: 'image/png',
        dataBase64: oversized,
      },
    });
    assert.equal(badSize.status, 400);
  });

  it('creates tables, prevents duplicate table numbers, generates printable QR sheet SVG + DataURL', async () => {
    const mgr = await loginManager(ctx.baseUrl);

    // Create Table 16 (QR-16)
    const createTable = await apiJson<{
      table: { id: string; tableCode: string; tableNumber: number; waiterPin: string };
      qrCode: { version: number; status: string };
      scanUrl: string;
    }>(ctx.baseUrl, '/api/manager/tables', {
      method: 'POST',
      token: mgr.token,
      json: { tableNumber: 16, label: 'Garden Table 16', capacity: 6 },
    });
    assert.equal(createTable.status, 201);
    assert.equal(createTable.body.table.tableCode, 'QR-16');
    assert.match(createTable.body.table.waiterPin, /^\d{4}$/);
    assert.equal(createTable.body.qrCode.version, 1);
    assert.ok(createTable.body.scanUrl.includes('/t/'));

    // Duplicate tableNumber returns 409
    const dupTable = await apiJson<ErrorEnvelope>(ctx.baseUrl, '/api/manager/tables', {
      method: 'POST',
      token: mgr.token,
      json: { tableNumber: 16, label: 'Dup 16' },
    });
    assert.equal(dupTable.status, 409);

    // Printable QR sheet returns 16 cards with valid SVG and PNG DataURL
    const sheetRes = await apiJson<{
      cards: Array<{
        tableCode: string;
        waiterPin: string;
        qrVersion: number;
        scanUrl: string;
        qrSvg: string;
        qrDataUrl: string;
      }>;
    }>(ctx.baseUrl, '/api/manager/tables/qr-sheet', { token: mgr.token });
    assert.equal(sheetRes.status, 200);
    assert.equal(sheetRes.body.cards.length, 16);
    const card16 = sheetRes.body.cards.find((c) => c.tableCode === 'QR-16');
    assert.ok(card16);
    assert.ok(card16.qrSvg.includes('<svg'));
    assert.ok(card16.qrDataUrl.startsWith('data:image/png;base64,'));
  });

  it('computes accurate Manager analytics and exports valid 8-sheet .xlsx workbook readable by ExcelJS', async () => {
    const mgr = await loginManager(ctx.baseUrl);
    const kitchen = await loginKitchen(ctx.baseUrl);

    // Configure 5% GST & UPI
    await apiJson(ctx.baseUrl, '/api/manager/settings', {
      method: 'PATCH',
      token: mgr.token,
      json: { gstPercent: 5, upiId: 'savali@okaxis' },
    });

    // Place and complete an order on QR-01, pay via UPI
    const qr1 = getTableQrInfoFromDb(ctx.appInstance, 'QR-01');
    const s1 = await verifyTableSession(ctx.baseUrl, qr1.qrToken);
    const o1 = await apiJson<{ order: { id: string } }>(
      ctx.baseUrl,
      '/api/customer/orders',
      {
        method: 'POST',
        token: s1.sessionToken,
        json: {
          items: [
            { menuItemId: 'item-biryani-03', quantity: 1 }, // पनीर टिक्का बिर्याणी 220
            { menuItemId: 'item-roti-naan-07', quantity: 2 }, // बटर नान 60 x 2 = 120
          ],
        },
      },
    );
    await apiJson(ctx.baseUrl, `/api/kitchen/orders/${o1.body.order.id}/status`, {
      method: 'PATCH',
      token: kitchen.token,
      json: { status: 'accepted' },
    });
    await apiJson(ctx.baseUrl, `/api/kitchen/orders/${o1.body.order.id}/status`, {
      method: 'PATCH',
      token: kitchen.token,
      json: { status: 'preparing' },
    });
    await apiJson(ctx.baseUrl, `/api/kitchen/orders/${o1.body.order.id}/status`, {
      method: 'PATCH',
      token: kitchen.token,
      json: { status: 'ready' },
    });
    await apiJson(ctx.baseUrl, `/api/kitchen/orders/${o1.body.order.id}/status`, {
      method: 'PATCH',
      token: kitchen.token,
      json: { status: 'served' },
    });

    const pay1 = await apiJson<{ payment: { id: string } }>(
      ctx.baseUrl,
      '/api/customer/payments/initiate',
      {
        method: 'POST',
        token: s1.sessionToken,
        json: { method: 'upi', utrReference: 'UTR998877' },
      },
    );
    await apiJson(ctx.baseUrl, `/api/manager/payments/${pay1.body.payment.id}/confirm`, {
      method: 'PATCH',
      token: mgr.token,
      json: { status: 'paid' },
    });

    // Analytics check: subtotal 340, 5% GST = 17, total = 357
    const analyticsRes = await apiJson<{
      todayRevenue: number;
      orderCount: number;
      averageOrderValue: number;
      statusCounts: Record<string, number>;
      popularItems: Array<{ nameEn: string; quantity: number }>;
      popularCategories: Array<{ categoryNameEn: string; quantity: number }>;
      peakHours: Array<{ hour: number; orders: number }>;
      tableActivity: Array<{ tableCode: string; orders: number }>;
      paymentBreakdown: Array<{ method: string; count: number; amount: number }>;
    }>(ctx.baseUrl, '/api/manager/analytics', { token: mgr.token });

    assert.equal(analyticsRes.status, 200);
    assert.equal(analyticsRes.body.todayRevenue, 357);
    assert.equal(analyticsRes.body.orderCount, 1);
    assert.equal(analyticsRes.body.averageOrderValue, 357);
    assert.equal(analyticsRes.body.statusCounts.served, 1);
    assert.ok(analyticsRes.body.popularItems.some((i) => i.nameEn === 'Paneer Tikka Biryani'));
    assert.ok(analyticsRes.body.popularCategories.length >= 2);
    assert.ok(analyticsRes.body.peakHours.length >= 1);
    assert.equal(analyticsRes.body.tableActivity[0].tableCode, 'QR-01');
    assert.equal(analyticsRes.body.paymentBreakdown[0].method, 'upi');
    assert.equal(analyticsRes.body.paymentBreakdown[0].amount, 357);

    // Export Excel and parse back with ExcelJS
    const exportRes = await fetch(`${ctx.baseUrl}/api/manager/export/excel`, {
      headers: { Authorization: `Bearer ${mgr.token}` },
    });
    assert.equal(exportRes.status, 200);
    assert.equal(
      exportRes.headers.get('content-type'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    const xlsxBuffer = Buffer.from(await exportRes.arrayBuffer());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsxBuffer as unknown as ArrayBuffer);

    const sheetNames = workbook.worksheets.map((ws) => ws.name);
    assert.deepEqual(sheetNames, [
      'Orders',
      'Order Items',
      'Revenue',
      'Payments',
      'Menu',
      'Tables',
      'Daily Summary',
      'Analytics',
    ]);

    // Verify structured columns & populated rows on each sheet
    const ordersSheet = workbook.getWorksheet('Orders')!;
    assert.equal(ordersSheet.getRow(1).getCell(1).value, 'Order Number');
    assert.equal(ordersSheet.rowCount, 2);

    const orderItemsSheet = workbook.getWorksheet('Order Items')!;
    assert.equal(orderItemsSheet.getRow(1).getCell(3).value, 'Item (MR)');
    assert.equal(orderItemsSheet.rowCount, 3); // header + 2 items

    const paymentsSheet = workbook.getWorksheet('Payments')!;
    assert.equal(paymentsSheet.getRow(1).getCell(9).value, 'UTR Ref');
    assert.equal(paymentsSheet.rowCount, 2);

    const menuSheet = workbook.getWorksheet('Menu')!;
    assert.equal(menuSheet.getRow(1).getCell(1).value, 'ID');
    assert.equal(menuSheet.rowCount, 187); // header + 186 seeded items

    const tablesSheet = workbook.getWorksheet('Tables')!;
    assert.equal(tablesSheet.rowCount, 16); // header + 15 seeded tables

    const analyticsSheet = workbook.getWorksheet('Analytics')!;
    assert.ok(analyticsSheet.rowCount >= 4);
  });

  it('enforces sliding-window rate limiting (429 RATE_LIMITED) and redacts ?token= in safe logger middleware', async () => {
    // Verify safe logger middleware never logs raw query token
    const origLog = console.log;
    const logs: string[] = [];
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    console.log = (...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    };
    try {
      const mw = createSafeLoggerMiddleware();
      const fakeReq = {
        method: 'GET',
        originalUrl: '/api/kitchen/events?token=super-secret-jwt-token&foo=bar',
      } as Request;
      let nextCalled = false;
      mw(fakeReq, {} as Response, (() => {
        nextCalled = true;
      }) as NextFunction);
      assert.equal(nextCalled, true);
      assert.equal(logs.some((l) => l.includes('super-secret-jwt-token')), false);
      assert.equal(logs.some((l) => l.includes('token=[REDACTED]')), true);
    } finally {
      console.log = origLog;
      process.env.NODE_ENV = prevEnv;
    }

    // Verify rate limiter returns 429 RATE_LIMITED when limit exceeded
    const limitedCtx = await startTestServer({
      envOverrides: { RATE_LIMIT_MAX: 3 },
    });
    try {
      for (let i = 0; i < 3; i++) {
        const res = await apiJson(limitedCtx.baseUrl, '/api/auth/kitchen/login', {
          method: 'POST',
          json: { pin: '2026' },
        });
        assert.equal(res.status, 200);
      }

      const blocked = await apiJson<ErrorEnvelope>(
        limitedCtx.baseUrl,
        '/api/auth/kitchen/login',
        {
          method: 'POST',
          json: { pin: '2026' },
        },
      );
      assert.equal(blocked.status, 429);
      assert.equal(blocked.body.error.code, 'RATE_LIMITED');
      assert.ok(blocked.headers.get('retry-after'));
    } finally {
      await limitedCtx.close();
    }
  });
});
