import crypto from 'node:crypto';
import { Router } from 'express';
import {
  formatApiError,
  haversineDistanceMeters,
  verifySessionSchema,
  type GpsMode,
  type VerificationMethod,
} from '@savali/shared';
import {
  getRestaurantRow,
  writeAuditLog,
  type QrCodeRow,
  type TableRow,
} from '../db/queries.js';
import type { AppContext } from '../middleware/auth.js';
import {
  hashToken,
  signJwt,
  verifyQrTokenSignature,
} from '../utils/crypto.js';
import { getClientIp, getPreferredLanguage } from '../utils/rateLimit.js';

interface QrTableJoinRow {
  qr_id: string;
  qr_table_id: string;
  qr_version: number;
  qr_status: string;
  table_id: string;
  table_restaurant_id: string;
  table_code: string;
  table_number: number;
  table_label: string;
  table_waiter_pin: string;
  table_is_active: number;
}

function lookupQrAndTable(
  ctx: AppContext,
  rawToken: string,
): {
  qr: Pick<QrCodeRow, 'id' | 'table_id' | 'version' | 'status'>;
  table: Pick<
    TableRow,
    'id' | 'restaurant_id' | 'table_code' | 'table_number' | 'label' | 'waiter_pin' | 'is_active'
  >;
} | null {
  const sigCheck = verifyQrTokenSignature(rawToken, ctx.env.QR_SIGNING_SECRET);
  if (!sigCheck) return null;

  const tokenHash = hashToken(rawToken.trim());
  const row = ctx.db
    .prepare(
      `SELECT
        q.id AS qr_id,
        q.table_id AS qr_table_id,
        q.version AS qr_version,
        q.status AS qr_status,
        t.id AS table_id,
        t.restaurant_id AS table_restaurant_id,
        t.table_code AS table_code,
        t.table_number AS table_number,
        t.label AS table_label,
        t.waiter_pin AS table_waiter_pin,
        t.is_active AS table_is_active
       FROM qr_codes q
       JOIN tables t ON t.id = q.table_id
       WHERE q.token_hash = ?
       LIMIT 1`,
    )
    .get(tokenHash) as QrTableJoinRow | undefined;

  if (!row || row.qr_id !== sigCheck.qrId) return null;

  return {
    qr: {
      id: row.qr_id,
      table_id: row.qr_table_id,
      version: row.qr_version,
      status: row.qr_status,
    },
    table: {
      id: row.table_id,
      restaurant_id: row.table_restaurant_id,
      table_code: row.table_code,
      table_number: row.table_number,
      label: row.table_label,
      waiter_pin: row.table_waiter_pin,
      is_active: row.table_is_active,
    },
  };
}

async function verifyTurnstileToken(
  secretKey: string,
  token: string,
  remoteIp: string,
): Promise<boolean> {
  try {
    const body = new URLSearchParams({
      secret: secretKey,
      response: token,
      remoteip: remoteIp,
    });
    const response = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      },
    );
    if (!response.ok) return false;
    const data = (await response.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

export function createQrSessionRouter(ctx: AppContext): Router {
  const router = Router();
  const qrRateLimit = ctx.rateLimiter.middleware('qrVerify', 30, 5 * 60 * 1000);

  router.get('/qr/:token/info', qrRateLimit, (req, res) => {
    const lang = getPreferredLanguage(req);
    const rawToken = decodeURIComponent(req.params.token ?? '').trim();
    const resolved = lookupQrAndTable(ctx, rawToken);

    if (!resolved || resolved.qr.status !== 'active') {
      res.status(403).json(formatApiError('QR_REVOKED_OR_INVALID', {}, lang));
      return;
    }

    if (resolved.table.is_active !== 1) {
      res.status(403).json(formatApiError('TABLE_DISABLED', {}, lang));
      return;
    }

    const restaurant = getRestaurantRow(ctx.db);
    res.json({
      table: {
        id: resolved.table.id,
        tableCode: resolved.table.table_code,
        tableNumber: resolved.table.table_number,
        label: resolved.table.label,
      },
      restaurant: {
        nameMr: restaurant.name_mr,
        nameEn: restaurant.name_en,
        gpsMode: restaurant.gps_mode as GpsMode,
        geofenceRadiusMeters: restaurant.geofence_radius_meters,
        turnstileEnabled: restaurant.turnstile_enabled === 1,
        turnstileSiteKey: ctx.env.TURNSTILE_SITE_KEY,
      },
    });
  });

  router.post('/sessions/verify', qrRateLimit, async (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = verifySessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const { qrToken, lat, lng, accuracyMeters, waiterPin, turnstileToken } = parsed.data;
    const resolved = lookupQrAndTable(ctx, qrToken);
    if (!resolved || resolved.qr.status !== 'active') {
      res.status(403).json(formatApiError('QR_REVOKED_OR_INVALID', {}, lang));
      return;
    }

    if (resolved.table.is_active !== 1) {
      res.status(403).json(formatApiError('TABLE_DISABLED', {}, lang));
      return;
    }

    const restaurant = getRestaurantRow(ctx.db);
    const clientIp = getClientIp(req);

    let turnstileBypassed = false;
    if (restaurant.turnstile_enabled === 1) {
      if (ctx.env.TURNSTILE_SECRET_KEY) {
        if (!turnstileToken) {
          res.status(403).json(formatApiError('TURNSTILE_FAILED', { reason: 'missing_token' }, lang));
          return;
        }
        const ok = await verifyTurnstileToken(
          ctx.env.TURNSTILE_SECRET_KEY,
          turnstileToken,
          clientIp,
        );
        if (!ok) {
          res.status(403).json(formatApiError('TURNSTILE_FAILED', {}, lang));
          return;
        }
      } else {
        turnstileBypassed = true;
      }
    } else if (!ctx.env.TURNSTILE_SECRET_KEY) {
      turnstileBypassed = true;
    }

    const gpsMode = restaurant.gps_mode as GpsMode;
    let verificationMethod: VerificationMethod = 'gps';
    let distanceMeters: number | null = null;

    if (lat !== undefined && lng !== undefined) {
      distanceMeters = haversineDistanceMeters(
        lat,
        lng,
        restaurant.latitude,
        restaurant.longitude,
      );
    }

    const verifyPinAttempt = (): boolean => {
      const lockStatus = ctx.rateLimiter.isPinLocked(clientIp, resolved.qr.id);
      if (lockStatus.locked) {
        res.setHeader('Retry-After', String(lockStatus.retryAfterSeconds));
        res
          .status(429)
          .json(
            formatApiError(
              'RATE_LIMITED',
              { reason: 'pin_cooldown', retryAfterSeconds: lockStatus.retryAfterSeconds },
              lang,
            ),
          );
        return false;
      }

      if (!waiterPin) {
        res.status(401).json(formatApiError('INVALID_WAITER_PIN', {}, lang));
        return false;
      }

      if (waiterPin !== resolved.table.waiter_pin) {
        const failure = ctx.rateLimiter.recordPinFailure(clientIp, resolved.qr.id);
        if (failure.locked) {
          res.setHeader('Retry-After', String(failure.retryAfterSeconds));
          res
            .status(429)
            .json(
              formatApiError(
                'RATE_LIMITED',
                { reason: 'pin_cooldown', retryAfterSeconds: failure.retryAfterSeconds },
                lang,
              ),
            );
          return false;
        }
        res
          .status(401)
          .json(
            formatApiError(
              'INVALID_WAITER_PIN',
              { attemptsRemaining: failure.attemptsRemaining },
              lang,
            ),
          );
        return false;
      }

      ctx.rateLimiter.clearPinFailures(clientIp, resolved.qr.id);
      verificationMethod = 'waiter_pin';
      return true;
    };

    const verifyGpsAttempt = (): boolean => {
      if (lat === undefined || lng === undefined) {
        res.status(403).json(formatApiError('LOCATION_DENIED', {}, lang));
        return false;
      }

      if (accuracyMeters !== undefined && accuracyMeters > 500) {
        res
          .status(403)
          .json(
            formatApiError(
              'LOCATION_OUTSIDE',
              { reason: 'low_accuracy', accuracyMeters },
              lang,
            ),
          );
        return false;
      }

      const computedDistance =
        distanceMeters ??
        haversineDistanceMeters(lat, lng, restaurant.latitude, restaurant.longitude);
      distanceMeters = computedDistance;

      if (computedDistance > restaurant.geofence_radius_meters) {
        res.status(403).json(
          formatApiError(
            'LOCATION_OUTSIDE',
            {
              distanceMeters: Math.round(computedDistance),
              radiusMeters: restaurant.geofence_radius_meters,
            },
            lang,
          ),
        );
        return false;
      }

      verificationMethod = 'gps';
      return true;
    };

    if (gpsMode === 'disabled_for_testing') {
      verificationMethod = 'disabled_for_testing';
    } else if (gpsMode === 'pin_only') {
      if (!verifyPinAttempt()) return;
    } else if (gpsMode === 'geofence') {
      if (!verifyGpsAttempt()) return;
    } else {
      // 'geofence_or_pin'
      if (waiterPin !== undefined) {
        if (!verifyPinAttempt()) return;
      } else if (lat !== undefined && lng !== undefined) {
        if (!verifyGpsAttempt()) return;
      } else {
        res.status(403).json(formatApiError('LOCATION_DENIED', {}, lang));
        return;
      }
    }

    const sessionId = crypto.randomUUID();
    const createdAt = new Date();
    const ttlMinutes = ctx.env.SESSION_TTL_MINUTES;
    const expiresAt = new Date(createdAt.getTime() + ttlMinutes * 60 * 1000);

    ctx.db
      .prepare(
        `INSERT INTO sessions (
          id, restaurant_id, table_id, qr_code_id, verification_method,
          verified_lat, verified_lng, accuracy_meters, distance_meters,
          status, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      )
      .run(
        sessionId,
        resolved.table.restaurant_id,
        resolved.table.id,
        resolved.qr.id,
        verificationMethod,
        lat ?? null,
        lng ?? null,
        accuracyMeters ?? null,
        distanceMeters !== null ? Math.round(distanceMeters * 100) / 100 : null,
        createdAt.toISOString(),
        expiresAt.toISOString(),
      );

    const sessionToken = signJwt(
      {
        type: 'customer_session',
        sessionId,
        tableId: resolved.table.id,
        qrCodeId: resolved.qr.id,
        restaurantId: resolved.table.restaurant_id,
      },
      ctx.env.JWT_SECRET,
      ttlMinutes * 60,
    );

    writeAuditLog(ctx.db, {
      actorRole: 'customer',
      actorId: sessionId,
      action: 'session_verified',
      entityType: 'session',
      entityId: sessionId,
      details: {
        tableCode: resolved.table.table_code,
        verificationMethod,
        distanceMeters:
          distanceMeters !== null ? Math.round(distanceMeters * 100) / 100 : null,
      },
    });

    res.json({
      sessionToken,
      session: {
        id: sessionId,
        tableId: resolved.table.id,
        tableCode: resolved.table.table_code,
        tableNumber: resolved.table.table_number,
        label: resolved.table.label,
        verificationMethod,
        expiresAt: expiresAt.toISOString(),
      },
      turnstileBypassed,
    });
  });

  return router;
}
