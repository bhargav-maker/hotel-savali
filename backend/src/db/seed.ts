import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import {
  RESTAURANT_DEFAULT_IDENTITY,
  SEED_MENU_CATEGORIES,
} from '@savali/shared';
import { env } from '../config/env.js';
import { openDatabase, withTransaction } from './connection.js';
import { initializeSchema } from './schema.js';
import {
  encryptText,
  generateQrToken,
  hashSecret,
  hashToken,
} from '../utils/crypto.js';

const INITIAL_TABLE_PINS = [
  '4821',
  '7394',
  '1956',
  '6208',
  '8537',
  '3149',
  '9672',
  '5083',
  '2465',
  '7814',
  '6390',
  '4157',
  '8926',
  '3504',
  '9241',
] as const;

export interface SeedOptions {
  qrSigningSecret?: string;
  managerEmail?: string;
  managerPassword?: string;
  kitchenPin?: string;
}

export interface SeedSummary {
  categoriesCount: number;
  itemsCount: number;
  needsPriceReviewCount: number;
  tablesCount: number;
}

export function seedDatabase(db: DatabaseSync, options?: SeedOptions): SeedSummary {
  const qrSecret = options?.qrSigningSecret ?? env.QR_SIGNING_SECRET;
  const managerEmail = (options?.managerEmail ?? env.MANAGER_EMAIL).trim().toLowerCase();
  const managerPassword = options?.managerPassword ?? env.MANAGER_PASSWORD;
  const kitchenPin = options?.kitchenPin ?? env.KITCHEN_PIN;
  const now = new Date().toISOString();

  initializeSchema(db);

  withTransaction(db, () => {
    // 1. Seed Restaurant
    db.prepare(
      `INSERT OR IGNORE INTO restaurants (
        id, name_mr, name_en, tagline_mr, tagline_en, address, plus_code, phone,
        opening_hours, rating, review_count, price_range, latitude, longitude,
        geofence_radius_meters, gps_mode, gst_percent, upi_id, upi_name,
        upi_qr_image_url, turnstile_enabled, about_mr, about_en, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      RESTAURANT_DEFAULT_IDENTITY.id,
      RESTAURANT_DEFAULT_IDENTITY.nameMr,
      RESTAURANT_DEFAULT_IDENTITY.nameEn,
      RESTAURANT_DEFAULT_IDENTITY.taglineMr,
      RESTAURANT_DEFAULT_IDENTITY.taglineEn,
      RESTAURANT_DEFAULT_IDENTITY.address,
      RESTAURANT_DEFAULT_IDENTITY.plusCode,
      RESTAURANT_DEFAULT_IDENTITY.phone,
      RESTAURANT_DEFAULT_IDENTITY.openingHours,
      RESTAURANT_DEFAULT_IDENTITY.rating,
      RESTAURANT_DEFAULT_IDENTITY.reviewCount,
      RESTAURANT_DEFAULT_IDENTITY.priceRange,
      RESTAURANT_DEFAULT_IDENTITY.latitude,
      RESTAURANT_DEFAULT_IDENTITY.longitude,
      RESTAURANT_DEFAULT_IDENTITY.geofenceRadiusMeters,
      'geofence_or_pin',
      0,
      '',
      'Hotel Savali Pure Veg',
      '',
      0,
      'हॉटेल सावली प्युअर व्हेज फॅमिली रेस्टॉरंट — चाळीसगावमध्ये अस्सल शुद्ध शाकाहारी चव, कुटुंबासाठी प्रशस्त बैठक व्यवस्था आणि मोफत पार्किंग.',
      'Hotel savali pure veg family restaurant — authentic 100% pure veg family dining in Takali Pr. Chalisgaon with warm hospitality and free parking.',
      now,
    );

    // 2. Seed Staff Users (Manager & Kitchen)
    const existingManager = db
      .prepare(`SELECT id FROM staff_users WHERE role = 'manager' LIMIT 1`)
      .get() as { id: string } | undefined;

    if (!existingManager) {
      db.prepare(
        `INSERT INTO staff_users (id, email, name, role, password_hash, pin_hash, google_sub, is_active, created_at)
         VALUES (?, ?, ?, 'manager', ?, NULL, NULL, 1, ?)`,
      ).run('staff-manager-default', managerEmail, 'Savali Manager', hashSecret(managerPassword), now);
    }

    const existingKitchen = db
      .prepare(`SELECT id FROM staff_users WHERE role = 'kitchen' LIMIT 1`)
      .get() as { id: string } | undefined;

    if (!existingKitchen) {
      db.prepare(
        `INSERT INTO staff_users (id, email, name, role, password_hash, pin_hash, google_sub, is_active, created_at)
         VALUES (?, NULL, ?, 'kitchen', NULL, ?, NULL, 1, ?)`,
      ).run('staff-kitchen-default', 'Savali Kitchen', hashSecret(kitchenPin), now);
    }

    // 3. Seed 15 Tables (QR-01..QR-15) + Active QR tokens
    const insertTableStmt = db.prepare(
      `INSERT OR IGNORE INTO tables (
        id, restaurant_id, table_code, table_number, label, capacity, waiter_pin, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    );
    const selectTableByCodeStmt = db.prepare(
      `SELECT id FROM tables WHERE table_code = ?`,
    );
    const selectActiveQrStmt = db.prepare(
      `SELECT id FROM qr_codes WHERE table_id = ? AND status = 'active' LIMIT 1`,
    );
    const insertQrStmt = db.prepare(
      `INSERT INTO qr_codes (id, table_id, token_hash, token_ciphertext, version, status, created_at, revoked_at)
       VALUES (?, ?, ?, ?, 1, 'active', ?, NULL)`,
    );

    for (let i = 1; i <= 15; i++) {
      const code = `QR-${String(i).padStart(2, '0')}`;
      const label = `Table ${String(i).padStart(2, '0')}`;
      const tableId = `table-${String(i).padStart(2, '0')}`;
      const waiterPin = INITIAL_TABLE_PINS[i - 1];

      insertTableStmt.run(
        tableId,
        RESTAURANT_DEFAULT_IDENTITY.id,
        code,
        i,
        label,
        4,
        waiterPin,
        now,
        now,
      );

      const tableRow = selectTableByCodeStmt.get(code) as { id: string } | undefined;
      if (tableRow) {
        const activeQr = selectActiveQrStmt.get(tableRow.id) as { id: string } | undefined;
        if (!activeQr) {
          const qrId = crypto.randomUUID();
          const token = generateQrToken(qrId, qrSecret);
          const tokenHash = hashToken(token);
          const tokenCiphertext = encryptText(token, qrSecret);
          insertQrStmt.run(qrId, tableRow.id, tokenHash, tokenCiphertext, now);
        }
      }
    }

    // 4. Seed 10 Categories & 186 Pure Veg Dishes
    const insertCategoryStmt = db.prepare(
      `INSERT OR IGNORE INTO menu_categories (
        id, restaurant_id, name_mr, name_en, description_mr, description_en,
        sort_order, is_active, is_deleted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`,
    );

    const insertItemStmt = db.prepare(
      `INSERT OR IGNORE INTO menu_items (
        id, category_id, name_mr, name_en, description_mr, description_en,
        price, image_url, model_glb_url, is_veg, is_available,
        needs_price_review, sort_order, is_deleted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '', '', 1, 1, ?, ?, 0, ?, ?)`,
    );

    for (const category of SEED_MENU_CATEGORIES) {
      const categoryId = `cat-${category.key}`;
      insertCategoryStmt.run(
        categoryId,
        RESTAURANT_DEFAULT_IDENTITY.id,
        category.nameMr,
        category.nameEn,
        category.descriptionMr,
        category.descriptionEn,
        category.sortOrder,
        now,
        now,
      );

      for (const item of category.items) {
        const itemId = `item-${category.key}-${String(item.sortOrder).padStart(2, '0')}`;
        insertItemStmt.run(
          itemId,
          categoryId,
          item.nameMr,
          item.nameEn,
          item.descriptionMr,
          item.descriptionEn,
          item.price,
          item.needsPriceReview ? 1 : 0,
          item.sortOrder,
          now,
          now,
        );
      }
    }
  });

  const categoriesRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM menu_categories WHERE is_deleted = 0`)
    .get() as { cnt: number };
  const itemsRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM menu_items WHERE is_deleted = 0`)
    .get() as { cnt: number };
  const reviewRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM menu_items WHERE is_deleted = 0 AND needs_price_review = 1`,
    )
    .get() as { cnt: number };
  const tablesRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM tables`)
    .get() as { cnt: number };

  return {
    categoriesCount: categoriesRow.cnt,
    itemsCount: itemsRow.cnt,
    needsPriceReviewCount: reviewRow.cnt,
    tablesCount: tablesRow.cnt,
  };
}

const isMainModule =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  const db = openDatabase(env.DATABASE_PATH);
  try {
    const summary = seedDatabase(db);
    console.log(
      `[seed] Hotel Savali DB seeded (${env.DATABASE_PATH}): ` +
        `${summary.categoriesCount} categories, ${summary.itemsCount} items ` +
        `(${summary.needsPriceReviewCount} needs_price_review), ${summary.tablesCount} tables.`,
    );
  } finally {
    db.close();
  }
}
