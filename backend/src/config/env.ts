import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BACKEND_DIR = path.resolve(__dirname, '../..');
export const WORKSPACE_ROOT = path.resolve(BACKEND_DIR, '..');

// Load .env from workspace root first, then backend/.env if present
dotenv.config({ path: path.join(WORKSPACE_ROOT, '.env') });
dotenv.config({ path: path.join(BACKEND_DIR, '.env') });

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseOptionalPositiveInt(value: string | undefined): number | null {
  if (!value || !value.trim()) return null;
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function resolveDatabasePath(rawPath?: string): string {
  const value = (rawPath ?? process.env.DATABASE_PATH ?? './data/hotel-savali.db').trim();
  if (!value || value === ':memory:') {
    return ':memory:';
  }
  return path.isAbsolute(value) ? value : path.resolve(BACKEND_DIR, value);
}

export interface AppEnv {
  PORT: number;
  NODE_ENV: string;
  DATABASE_PATH: string;
  UPLOADS_DIR: string;
  FRONTEND_URL: string;
  JWT_SECRET: string;
  QR_SIGNING_SECRET: string;
  SESSION_TTL_MINUTES: number;
  MANAGER_EMAIL: string;
  MANAGER_PASSWORD: string;
  KITCHEN_PIN: string;
  GOOGLE_OAUTH_CLIENT_ID: string;
  TURNSTILE_SITE_KEY: string;
  TURNSTILE_SECRET_KEY: string;
  RATE_LIMIT_MAX: number | null;
  GCS_BUCKET_NAME: string;
  R2_BUCKET_NAME: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  DATABASE_URL: string;
}

export function getEnv(): AppEnv {
  return {
    PORT: parsePositiveInt(process.env.PORT, 4000),
    NODE_ENV: (process.env.NODE_ENV ?? 'development').trim(),
    DATABASE_PATH: resolveDatabasePath(process.env.DATABASE_PATH),
    UPLOADS_DIR: path.resolve(BACKEND_DIR, 'uploads'),
    FRONTEND_URL: (process.env.FRONTEND_URL ?? 'http://localhost:5173').trim(),
    JWT_SECRET:
      (process.env.JWT_SECRET ?? '').trim() ||
      'dev-change-this-secret-in-production-32chars',
    QR_SIGNING_SECRET:
      (process.env.QR_SIGNING_SECRET ?? '').trim() ||
      'dev-qr-signing-secret-change-in-production',
    SESSION_TTL_MINUTES: parsePositiveInt(process.env.SESSION_TTL_MINUTES, 180),
    MANAGER_EMAIL:
      (process.env.MANAGER_EMAIL ?? '').trim() || 'manager@hotelsavali.in',
    MANAGER_PASSWORD:
      (process.env.MANAGER_PASSWORD ?? '').trim() || 'Savali@2026',
    KITCHEN_PIN: (process.env.KITCHEN_PIN ?? '').trim() || '2026',
    GOOGLE_OAUTH_CLIENT_ID: (process.env.GOOGLE_OAUTH_CLIENT_ID ?? '').trim(),
    TURNSTILE_SITE_KEY: (process.env.TURNSTILE_SITE_KEY ?? '').trim(),
    TURNSTILE_SECRET_KEY: (process.env.TURNSTILE_SECRET_KEY ?? '').trim(),
    RATE_LIMIT_MAX: parseOptionalPositiveInt(process.env.RATE_LIMIT_MAX),
    GCS_BUCKET_NAME: (process.env.GCS_BUCKET_NAME ?? '').trim(),
    R2_BUCKET_NAME: (process.env.R2_BUCKET_NAME ?? '').trim(),
    SUPABASE_URL: (process.env.SUPABASE_URL ?? '').trim(),
    SUPABASE_ANON_KEY: (process.env.SUPABASE_ANON_KEY ?? '').trim(),
    DATABASE_URL: (process.env.DATABASE_URL ?? '').trim(),
  };
}

export const env = getEnv();
