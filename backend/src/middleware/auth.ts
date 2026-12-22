import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  formatApiError,
  type QrCodeRecord,
  type SessionRecord,
  type StaffAuthUser,
  type TableRecord,
} from '@savali/shared';
import type { AppEnv } from '../config/env.js';
import {
  mapQrCode,
  mapSession,
  mapTable,
  type QrCodeRow,
  type SessionRow,
  type TableRow,
} from '../db/queries.js';
import {
  verifyJwt,
  type CustomerSessionJwtPayload,
  type StaffJwtPayload,
} from '../utils/crypto.js';
import {
  getPreferredLanguage,
  SlidingWindowRateLimiter,
} from '../utils/rateLimit.js';
import type { SseHub } from '../utils/sse.js';

export interface AppContext {
  db: DatabaseSync;
  env: AppEnv;
  sse: SseHub;
  rateLimiter: SlidingWindowRateLimiter;
}

export interface CustomerSessionContext {
  session: SessionRecord;
  table: TableRecord;
  qrCode: QrCodeRecord;
}

declare global {
  namespace Express {
    interface Request {
      staffUser?: StaffAuthUser;
      customerContext?: CustomerSessionContext;
    }
  }
}

export function extractAuthToken(req: Request, allowQueryToken = false): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  if (allowQueryToken && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export function createSafeLoggerMiddleware() {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const sanitizedUrl = req.originalUrl.replace(/([?&]token=)[^&]*/gi, '$1[REDACTED]');
    if (process.env.NODE_ENV === 'development') {
      console.log(`[http] ${req.method} ${sanitizedUrl}`);
    }
    next();
  };
}

interface StaffUserRow {
  id: string;
  email: string | null;
  name: string;
  role: 'manager' | 'kitchen';
  is_active: number;
}

function authenticateStaff(
  ctx: AppContext,
  req: Request,
  res: Response,
  allowedRoles: readonly ('manager' | 'kitchen')[],
  allowQueryToken = false,
): StaffAuthUser | null {
  const lang = getPreferredLanguage(req);
  const token = extractAuthToken(req, allowQueryToken);
  if (!token) {
    res.status(401).json(formatApiError('UNAUTHORIZED', {}, lang));
    return null;
  }

  const decoded = verifyJwt<StaffJwtPayload>(token, ctx.env.JWT_SECRET);
  if (!decoded || decoded.type !== 'staff' || !decoded.sub) {
    res.status(401).json(formatApiError('UNAUTHORIZED', {}, lang));
    return null;
  }

  const staffRow = ctx.db
    .prepare(
      `SELECT id, email, name, role, is_active FROM staff_users WHERE id = ? LIMIT 1`,
    )
    .get(decoded.sub) as StaffUserRow | undefined;

  if (!staffRow || staffRow.is_active !== 1) {
    res.status(401).json(formatApiError('UNAUTHORIZED', {}, lang));
    return null;
  }

  if (!allowedRoles.includes(staffRow.role)) {
    res.status(403).json(formatApiError('FORBIDDEN', { role: staffRow.role }, lang));
    return null;
  }

  return {
    id: staffRow.id,
    email: staffRow.email ?? undefined,
    name: staffRow.name,
    role: staffRow.role,
  };
}

export function requireManager(ctx: AppContext, allowQueryToken = false) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = authenticateStaff(ctx, req, res, ['manager'], allowQueryToken);
    if (!user) return;
    req.staffUser = user;
    next();
  };
}

export function requireKitchenOrManager(ctx: AppContext, allowQueryToken = false) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = authenticateStaff(ctx, req, res, ['kitchen', 'manager'], allowQueryToken);
    if (!user) return;
    req.staffUser = user;
    next();
  };
}

export function requireStaff(ctx: AppContext) {
  return requireKitchenOrManager(ctx, false);
}

export function requireCustomerSession(ctx: AppContext, allowQueryToken = false) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const lang = getPreferredLanguage(req);
    const token = extractAuthToken(req, allowQueryToken);
    if (!token) {
      res.status(401).json(formatApiError('SESSION_EXPIRED', { reason: 'missing_token' }, lang));
      return;
    }

    const decoded = verifyJwt<CustomerSessionJwtPayload>(token, ctx.env.JWT_SECRET);
    if (!decoded || decoded.type !== 'customer_session' || !decoded.sessionId) {
      res.status(401).json(formatApiError('SESSION_EXPIRED', { reason: 'invalid_token' }, lang));
      return;
    }

    const sessionRow = ctx.db
      .prepare(`SELECT * FROM sessions WHERE id = ? LIMIT 1`)
      .get(decoded.sessionId) as SessionRow | undefined;
    if (!sessionRow) {
      res.status(401).json(formatApiError('SESSION_EXPIRED', { reason: 'not_found' }, lang));
      return;
    }

    const tableRow = ctx.db
      .prepare(`SELECT * FROM tables WHERE id = ? LIMIT 1`)
      .get(sessionRow.table_id) as TableRow | undefined;
    if (!tableRow || tableRow.is_active !== 1) {
      res.status(403).json(formatApiError('TABLE_DISABLED', {}, lang));
      return;
    }

    const qrRow = ctx.db
      .prepare(`SELECT * FROM qr_codes WHERE id = ? LIMIT 1`)
      .get(sessionRow.qr_code_id) as QrCodeRow | undefined;
    if (!qrRow || qrRow.status !== 'active') {
      res.status(403).json(formatApiError('QR_REVOKED_OR_INVALID', {}, lang));
      return;
    }

    const expiresMs = Date.parse(sessionRow.expires_at);
    if (
      sessionRow.status !== 'active' ||
      !Number.isFinite(expiresMs) ||
      expiresMs <= Date.now()
    ) {
      if (sessionRow.status === 'active') {
        ctx.db
          .prepare(`UPDATE sessions SET status = 'expired' WHERE id = ?`)
          .run(sessionRow.id);
      }
      res.status(401).json(formatApiError('SESSION_EXPIRED', { reason: 'expired' }, lang));
      return;
    }

    req.customerContext = {
      session: mapSession(sessionRow),
      table: mapTable(tableRow),
      qrCode: mapQrCode(qrRow),
    };
    next();
  };
}
