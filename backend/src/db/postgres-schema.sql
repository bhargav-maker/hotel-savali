-- Hotel Savali Pure Veg Family Restaurant — PostgreSQL / Supabase-ready DDL
-- Mirrors backend/src/db/schema.ts (SQLite) for cloud migration readiness.

CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY,
  name_mr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  tagline_mr TEXT DEFAULT '',
  tagline_en TEXT DEFAULT '',
  address TEXT NOT NULL,
  plus_code TEXT DEFAULT '',
  phone TEXT NOT NULL,
  opening_hours TEXT NOT NULL,
  rating DOUBLE PRECISION NOT NULL DEFAULT 4.6,
  review_count INTEGER NOT NULL DEFAULT 193,
  price_range TEXT NOT NULL DEFAULT '₹200–400',
  latitude DOUBLE PRECISION NOT NULL DEFAULT 20.4703676,
  longitude DOUBLE PRECISION NOT NULL DEFAULT 75.0202225,
  geofence_radius_meters INTEGER NOT NULL DEFAULT 100,
  gps_mode TEXT NOT NULL DEFAULT 'geofence_or_pin',
  gst_percent DOUBLE PRECISION NOT NULL DEFAULT 0,
  upi_id TEXT DEFAULT '',
  upi_name TEXT DEFAULT 'Hotel Savali Pure Veg',
  upi_qr_image_url TEXT DEFAULT '',
  turnstile_enabled INTEGER NOT NULL DEFAULT 0,
  about_mr TEXT DEFAULT '',
  about_en TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS tables (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  table_code TEXT NOT NULL UNIQUE,
  table_number INTEGER NOT NULL UNIQUE,
  label TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 4,
  waiter_pin TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS qr_codes (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES tables(id),
  token_hash TEXT NOT NULL UNIQUE,
  token_ciphertext TEXT NOT NULL,
  version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_qr_codes_table_status
  ON qr_codes(table_id, status);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  table_id TEXT NOT NULL REFERENCES tables(id),
  qr_code_id TEXT NOT NULL REFERENCES qr_codes(id),
  verification_method TEXT NOT NULL,
  verified_lat DOUBLE PRECISION,
  verified_lng DOUBLE PRECISION,
  accuracy_meters DOUBLE PRECISION,
  distance_meters DOUBLE PRECISION,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_table_status
  ON sessions(table_id, status);

CREATE TABLE IF NOT EXISTS menu_categories (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  name_mr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_mr TEXT DEFAULT '',
  description_en TEXT DEFAULT '',
  sort_order INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES menu_categories(id),
  name_mr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_mr TEXT DEFAULT '',
  description_en TEXT DEFAULT '',
  price DOUBLE PRECISION NOT NULL,
  image_url TEXT DEFAULT '',
  model_glb_url TEXT DEFAULT '',
  is_veg INTEGER NOT NULL DEFAULT 1,
  is_available INTEGER NOT NULL DEFAULT 1,
  needs_price_review INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_menu_items_category
  ON menu_items(category_id, is_deleted, sort_order);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  table_id TEXT NOT NULL REFERENCES tables(id),
  session_id TEXT NOT NULL REFERENCES sessions(id),
  idempotency_key TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  notes TEXT DEFAULT '',
  subtotal DOUBLE PRECISION NOT NULL,
  tax_amount DOUBLE PRECISION NOT NULL,
  total_amount DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  served_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_session_idempotency
  ON orders(session_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_session
  ON orders(session_id, created_at);

CREATE INDEX IF NOT EXISTS idx_orders_status
  ON orders(status, created_at);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id TEXT NOT NULL REFERENCES menu_items(id),
  item_name_mr TEXT NOT NULL,
  item_name_en TEXT NOT NULL,
  category_name_mr TEXT NOT NULL,
  category_name_en TEXT NOT NULL,
  unit_price DOUBLE PRECISION NOT NULL,
  quantity INTEGER NOT NULL,
  line_total DOUBLE PRECISION NOT NULL,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_order_items_order
  ON order_items(order_id);

CREATE TABLE IF NOT EXISTS waiter_requests (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES tables(id),
  session_id TEXT NOT NULL REFERENCES sessions(id),
  type TEXT NOT NULL,
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  handled_by TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  handled_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_waiter_requests_status
  ON waiter_requests(status, created_at);

CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  bill_number TEXT NOT NULL UNIQUE,
  table_id TEXT NOT NULL REFERENCES tables(id),
  session_id TEXT NOT NULL UNIQUE REFERENCES sessions(id),
  subtotal DOUBLE PRECISION NOT NULL,
  tax_percent DOUBLE PRECISION NOT NULL,
  tax_amount DOUBLE PRECISION NOT NULL,
  discount_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_amount DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  bill_id TEXT NOT NULL REFERENCES bills(id),
  session_id TEXT NOT NULL REFERENCES sessions(id),
  table_id TEXT NOT NULL REFERENCES tables(id),
  method TEXT NOT NULL,
  status TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  received_amount DOUBLE PRECISION,
  change_returned DOUBLE PRECISION DEFAULT 0,
  utr_reference TEXT DEFAULT '',
  confirmed_by TEXT,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  confirmed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payments_bill
  ON payments(bill_id, created_at);

CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  password_hash TEXT,
  pin_hash TEXT,
  google_sub TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_role TEXT NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json TEXT,
  created_at TIMESTAMPTZ NOT NULL
);
