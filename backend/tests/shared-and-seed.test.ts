import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildUpiUri,
  calculateBillTotals,
  createOrderSchema,
  ERROR_MESSAGES,
  formatApiError,
  haversineDistanceMeters,
  isValidOrderTransition,
  kitchenLoginSchema,
  managerLoginSchema,
  RESTAURANT_DEFAULT_COORDS,
  RESTAURANT_DEFAULT_IDENTITY,
  SEED_MENU_CATEGORIES,
  SEED_MENU_TOTAL_CATEGORIES,
  SEED_MENU_TOTAL_ITEMS,
  verifySessionSchema,
  type ApiErrorCode,
  type OrderStatus,
} from '@savali/shared';
import { openDatabase } from '../src/db/connection.js';
import { initializeSchema } from '../src/db/schema.js';
import { seedDatabase } from '../src/db/seed.js';
import { apiJson, startTestServer } from './helpers/testServer.js';

describe('Shared Domain Logic & Real Hotel Savali Seed Menu', () => {
  it('seeds exact 10 Marathi categories and 186 Pure Veg dishes with no Main Course or xlsx usage', () => {
    const expectedCategories = [
      { nameMr: 'राईस का मजा', count: 23 },
      { nameMr: 'बिर्याणी', count: 14 },
      { nameMr: 'आईस्क्रिम', count: 8 },
      { nameMr: 'व्हेज का तडका', count: 50 },
      { nameMr: 'रोटी नान', count: 33 },
      { nameMr: 'वॉटर', count: 5 },
      { nameMr: 'स्नॅक्स', count: 20 },
      { nameMr: 'सुपस्', count: 8 },
      { nameMr: 'तंदुरी का धमाका', count: 19 },
      { nameMr: 'इंडियन', count: 6 },
    ];

    assert.equal(SEED_MENU_TOTAL_CATEGORIES, 10);
    assert.equal(SEED_MENU_CATEGORIES.length, 10);
    assert.equal(SEED_MENU_TOTAL_ITEMS, 186);

    const actualPairs = SEED_MENU_CATEGORIES.map((c) => ({
      nameMr: c.nameMr,
      count: c.items.length,
    }));
    assert.deepEqual(actualPairs, expectedCategories);

    // No generic "Main Course" category
    for (const cat of SEED_MENU_CATEGORIES) {
      assert.notEqual(cat.nameEn.toLowerCase(), 'main course');
      assert.notEqual(cat.nameMr, 'मेन कोर्स');
    }

    // Verify all 186 dishes are 100% pure veg, bilingual, positive prices, and only 8 Ice Cream items flagged needsPriceReview
    let totalItems = 0;
    let priceReviewCount = 0;
    for (const cat of SEED_MENU_CATEGORIES) {
      for (const item of cat.items) {
        totalItems++;
        assert.equal(item.isVeg, true);
        assert.equal(item.isAvailable, true);
        assert.ok(item.nameMr.trim().length > 0);
        assert.ok(item.nameEn.trim().length > 0);
        assert.ok(item.descriptionMr.trim().length > 0);
        assert.ok(item.descriptionEn.trim().length > 0);
        assert.ok(item.price > 0);

        if (cat.nameMr === 'आईस्क्रिम') {
          assert.equal(item.needsPriceReview, true, `Expected ${item.nameMr} to have needsPriceReview`);
          assert.ok(item.price >= 60 && item.price <= 80, `Expected ${item.nameMr} price ₹60-₹80, got ${item.price}`);
          priceReviewCount++;
        } else {
          assert.equal(item.needsPriceReview, false, `Unexpected needsPriceReview on ${item.nameMr}`);
        }
      }
    }
    assert.equal(totalItems, 186);
    assert.equal(priceReviewCount, 8);

    // Spot-check exact prices across all 10 categories
    const itemByMr = new Map(
      SEED_MENU_CATEGORIES.flatMap((c) => c.items.map((item) => [item.nameMr, item.price] as const)),
    );
    assert.equal(itemByMr.get('व्हेज फ्राईड राईस'), 170);
    assert.equal(itemByMr.get('बटर दाल खिचडी तडका'), 180);
    assert.equal(itemByMr.get('पनीर टिक्का बिर्याणी'), 220);
    assert.equal(itemByMr.get('शेव भाजी'), 100);
    assert.equal(itemByMr.get('पनीर चंगेजी'), 230);
    assert.equal(itemByMr.get('तंदुरी रोटी'), 15);
    assert.equal(itemByMr.get('बास्केट रोटी'), 200);
    assert.equal(itemByMr.get('मिनरल वॉटर'), 20);
    assert.equal(itemByMr.get('रेड ब्ल्यु'), 160);
    assert.equal(itemByMr.get('मसाला पापड'), 30);
    assert.equal(itemByMr.get('टोमॅटो सुप'), 100);
    assert.equal(itemByMr.get('तंदुरी प्लेटर'), 600);
    assert.equal(itemByMr.get('गुजराथी कडी'), 160);

    // Ensure Hotel_Savali_Menu.xlsx is never referenced or parsed by seed logic
    const seedSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/db/seed.ts'), 'utf8');
    const sharedSeedSrc = fs.readFileSync(
      path.resolve(process.cwd(), '../shared/src/seedMenu.ts'),
      'utf8',
    );
    assert.equal(seedSrc.includes('Hotel_Savali_Menu.xlsx'), false);
    assert.equal(sharedSeedSrc.includes('Hotel_Savali_Menu.xlsx'), false);
  });

  it('seedDatabase is idempotent and seeds restaurant identity, 15 tables (QR-01..QR-15), 10 categories, 186 dishes', async () => {
    const db = openDatabase(':memory:');
    try {
      initializeSchema(db);
      const first = seedDatabase(db);
      const second = seedDatabase(db);

      assert.equal(first.categoriesCount, 10);
      assert.equal(first.itemsCount, 186);
      assert.equal(first.needsPriceReviewCount, 8);
      assert.equal(first.tablesCount, 15);
      assert.deepEqual(second, first);

      const tableRows = db
        .prepare(`SELECT table_code, table_number, waiter_pin FROM tables ORDER BY table_number ASC`)
        .all() as Array<{ table_code: string; table_number: number; waiter_pin: string }>;
      assert.equal(tableRows.length, 15);
      assert.equal(tableRows[0].table_code, 'QR-01');
      assert.equal(tableRows[14].table_code, 'QR-15');

      // Waiter PINs are unique 4-digit strings
      const uniquePins = new Set(tableRows.map((r) => r.waiter_pin));
      assert.equal(uniquePins.size, 15);
      for (const pin of uniquePins) {
        assert.match(pin, /^\d{4}$/);
      }
    } finally {
      db.close();
    }

    // Verify via public API endpoints
    const ctx = await startTestServer();
    try {
      const restRes = await apiJson<{ restaurant: typeof RESTAURANT_DEFAULT_IDENTITY & { turnstileEnabled: boolean } }>(
        ctx.baseUrl,
        '/api/public/restaurant',
      );
      assert.equal(restRes.status, 200);
      assert.equal(restRes.body.restaurant.latitude, 20.4703676);
      assert.equal(restRes.body.restaurant.longitude, 75.0202225);
      assert.equal(restRes.body.restaurant.phone, '090110 15156');
      assert.equal(restRes.body.restaurant.rating, 4.6);
      assert.equal(restRes.body.restaurant.reviewCount, 193);

      const menuRes = await apiJson<{ categories: Array<{ nameMr: string; items: unknown[] }> }>(
        ctx.baseUrl,
        '/api/public/menu',
      );
      assert.equal(menuRes.status, 200);
      assert.equal(menuRes.body.categories.length, 10);
      const count = menuRes.body.categories.reduce((sum, c) => sum + c.items.length, 0);
      assert.equal(count, 186);
    } finally {
      await ctx.close();
    }
  });

  it('calculates haversineDistanceMeters accurately around Hotel Savali coordinates', () => {
    const { lat, lng } = RESTAURANT_DEFAULT_COORDS;
    assert.equal(haversineDistanceMeters(lat, lng, lat, lng), 0);

    // ~45m north
    const insideDist = haversineDistanceMeters(lat, lng, lat + 0.0004, lng);
    assert.ok(insideDist > 30 && insideDist < 60, `Expected ~44m, got ${insideDist}`);

    // ~220m north (outside 100m geofence)
    const outsideDist = haversineDistanceMeters(lat, lng, lat + 0.002, lng);
    assert.ok(outsideDist > 200 && outsideDist < 250, `Expected ~222m, got ${outsideDist}`);

    // Symmetry check
    const reverse = haversineDistanceMeters(lat + 0.002, lng + 0.001, lat, lng);
    const forward = haversineDistanceMeters(lat, lng, lat + 0.002, lng + 0.001);
    assert.ok(Math.abs(forward - reverse) < 1e-6);
  });

  it('computes calculateBillTotals with pre-tax discount clamping, GST calculation, and rounding', () => {
    // Normal calculation with 5% GST and ₹50 discount
    assert.deepEqual(calculateBillTotals(350, 5, 50), {
      subtotal: 350,
      discountAmount: 50,
      taxableAmount: 300,
      taxAmount: 15,
      totalAmount: 315,
    });

    // Discount exceeding subtotal is clamped to subtotal
    assert.deepEqual(calculateBillTotals(200, 5, 500), {
      subtotal: 200,
      discountAmount: 200,
      taxableAmount: 0,
      taxAmount: 0,
      totalAmount: 0,
    });

    // Negative discount is clamped to 0
    assert.deepEqual(calculateBillTotals([100.33, 49.67], 5, -20), {
      subtotal: 150,
      discountAmount: 0,
      taxableAmount: 150,
      taxAmount: 7.5,
      totalAmount: 157.5,
    });

    // Fractional GST rounding
    assert.deepEqual(calculateBillTotals(199, 5, 10), {
      subtotal: 199,
      discountAmount: 10,
      taxableAmount: 189,
      taxAmount: 9.45,
      totalAmount: 198.45,
    });
  });

  it('builds RFC-compliant UPI URI only when upiId is configured', () => {
    assert.equal(
      buildUpiUri({
        upiId: '   ',
        upiName: 'Hotel Savali',
        amount: 315,
        orderRef: 'BILL-2026-0001',
      }),
      null,
    );

    const uri = buildUpiUri({
      upiId: 'savali@okaxis',
      upiName: 'Hotel Savali Pure Veg',
      amount: 315.5,
      orderRef: 'BILL-2026-0001',
      note: 'Table QR-01',
    });
    assert.ok(uri && uri.startsWith('upi://pay?'));
    const parsed = new URL(uri!);
    assert.equal(parsed.searchParams.get('pa'), 'savali@okaxis');
    assert.equal(parsed.searchParams.get('pn'), 'Hotel Savali Pure Veg');
    assert.equal(parsed.searchParams.get('am'), '315.50');
    assert.equal(parsed.searchParams.get('cu'), 'INR');
    assert.equal(parsed.searchParams.get('tr'), 'BILL-2026-0001');
    assert.equal(parsed.searchParams.get('tn'), 'Table QR-01');
  });

  it('validates Zod schemas, order state transitions, and bilingual formatApiError messages', () => {
    assert.equal(verifySessionSchema.safeParse({ qrToken: 'short' }).success, false);
    assert.equal(
      verifySessionSchema.safeParse({
        qrToken: 'valid-token-123456',
        lat: 20.47,
        lng: 75.02,
        waiterPin: '4821',
      }).success,
      true,
    );
    assert.equal(
      verifySessionSchema.safeParse({
        qrToken: 'valid-token-123456',
        waiterPin: '12',
      }).success,
      false,
    );

    assert.equal(createOrderSchema.safeParse({ items: [] }).success, false);
    assert.equal(
      createOrderSchema.safeParse({
        items: [{ menuItemId: 'item-1', quantity: 2, notes: 'Less spicy' }],
        idempotencyKey: 'key-1',
      }).success,
      true,
    );

    assert.equal(kitchenLoginSchema.safeParse({ pin: '2026' }).success, true);
    assert.equal(kitchenLoginSchema.safeParse({ pin: 'abcd' }).success, false);
    assert.equal(
      managerLoginSchema.safeParse({ email: 'not-email', password: 'x' }).success,
      false,
    );

    // State machine checks
    const validPairs: Array<[OrderStatus, OrderStatus]> = [
      ['new', 'accepted'],
      ['new', 'rejected'],
      ['new', 'cancelled'],
      ['accepted', 'preparing'],
      ['accepted', 'cancelled'],
      ['preparing', 'ready'],
      ['preparing', 'cancelled'],
      ['ready', 'served'],
    ];
    for (const [from, to] of validPairs) {
      assert.equal(isValidOrderTransition(from, to), true, `Expected ${from} -> ${to} valid`);
    }

    const invalidPairs: Array<[OrderStatus, OrderStatus]> = [
      ['new', 'ready'],
      ['new', 'served'],
      ['accepted', 'served'],
      ['ready', 'cancelled'],
      ['served', 'new'],
      ['rejected', 'accepted'],
      ['cancelled', 'preparing'],
    ];
    for (const [from, to] of invalidPairs) {
      assert.equal(isValidOrderTransition(from, to), false, `Expected ${from} -> ${to} invalid`);
    }

    // Bilingual API error messages
    const requiredCodes: ApiErrorCode[] = [
      'LOCATION_DENIED',
      'LOCATION_OUTSIDE',
      'SESSION_EXPIRED',
      'PAYMENT_FAILED',
      'QR_REVOKED_OR_INVALID',
      'TABLE_DISABLED',
      'INVALID_WAITER_PIN',
      'TURNSTILE_FAILED',
      'BILL_ALREADY_SETTLED',
      'CATEGORY_HAS_ITEMS',
      'GOOGLE_OAUTH_NOT_CONFIGURED',
    ];
    for (const code of requiredCodes) {
      assert.ok(ERROR_MESSAGES[code].en.length > 0);
      assert.ok(ERROR_MESSAGES[code].mr.length > 0);

      const enErr = formatApiError(code, { sample: 1 }, 'en');
      const mrErr = formatApiError(code, { sample: 1 }, 'mr');
      assert.equal(enErr.error.code, code);
      assert.equal(enErr.error.message, ERROR_MESSAGES[code].en);
      assert.equal(mrErr.error.message, ERROR_MESSAGES[code].mr);
      assert.equal(enErr.error.messageMr, ERROR_MESSAGES[code].mr);
      assert.equal(enErr.error.messageEn, ERROR_MESSAGES[code].en);
      assert.deepEqual(enErr.error.details, { sample: 1 });
    }
  });
});
