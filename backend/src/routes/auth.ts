import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import {
  formatApiError,
  googleLoginSchema,
  kitchenLoginSchema,
  managerLoginSchema,
} from '@savali/shared';
import { writeAuditLog } from '../db/queries.js';
import { requireStaff, type AppContext } from '../middleware/auth.js';
import { signJwt, verifySecret } from '../utils/crypto.js';
import { getPreferredLanguage } from '../utils/rateLimit.js';

interface StaffRow {
  id: string;
  email: string | null;
  name: string;
  role: 'manager' | 'kitchen';
  password_hash: string | null;
  pin_hash: string | null;
  google_sub: string | null;
  is_active: number;
}

const STAFF_JWT_TTL_SECONDS = 12 * 60 * 60;

export function createAuthRouter(ctx: AppContext): Router {
  const router = Router();
  const authRateLimit = ctx.rateLimiter.middleware('auth', 15, 5 * 60 * 1000);

  router.post('/auth/manager/login', authRateLimit, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = managerLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const row = ctx.db
      .prepare(
        `SELECT * FROM staff_users WHERE LOWER(email) = ? AND role = 'manager' AND is_active = 1 LIMIT 1`,
      )
      .get(email) as StaffRow | undefined;

    if (!row || !verifySecret(parsed.data.password, row.password_hash)) {
      res
        .status(401)
        .json(formatApiError('UNAUTHORIZED', { reason: 'invalid_credentials' }, lang));
      return;
    }

    const token = signJwt(
      {
        type: 'staff',
        sub: row.id,
        role: 'manager',
        name: row.name,
        email: row.email ?? undefined,
      },
      ctx.env.JWT_SECRET,
      STAFF_JWT_TTL_SECONDS,
    );

    writeAuditLog(ctx.db, {
      actorRole: 'manager',
      actorId: row.id,
      action: 'manager_login',
      entityType: 'staff_user',
      entityId: row.id,
    });

    res.json({
      token,
      user: {
        id: row.id,
        email: row.email ?? undefined,
        name: row.name,
        role: 'manager' as const,
      },
    });
  });

  router.post('/auth/manager/google', authRateLimit, async (req, res) => {
    const lang = getPreferredLanguage(req);
    if (!ctx.env.GOOGLE_OAUTH_CLIENT_ID) {
      res
        .status(501)
        .json(formatApiError('GOOGLE_OAUTH_NOT_CONFIGURED', {}, lang));
      return;
    }

    const parsed = googleLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    try {
      const client = new OAuth2Client(ctx.env.GOOGLE_OAUTH_CLIENT_ID);
      const ticket = await client.verifyIdToken({
        idToken: parsed.data.credential,
        audience: ctx.env.GOOGLE_OAUTH_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      const validIssuer =
        payload?.iss === 'accounts.google.com' ||
        payload?.iss === 'https://accounts.google.com';

      if (
        !payload ||
        !validIssuer ||
        payload.aud !== ctx.env.GOOGLE_OAUTH_CLIENT_ID ||
        payload.email_verified !== true ||
        !payload.email ||
        !payload.sub
      ) {
        res
          .status(401)
          .json(formatApiError('UNAUTHORIZED', { reason: 'invalid_google_token' }, lang));
        return;
      }

      const normalizedEmail = payload.email.trim().toLowerCase();
      const row = ctx.db
        .prepare(
          `SELECT * FROM staff_users
           WHERE role = 'manager' AND is_active = 1
             AND (google_sub = ? OR LOWER(email) = ?)
           LIMIT 1`,
        )
        .get(payload.sub, normalizedEmail) as StaffRow | undefined;

      if (!row) {
        res
          .status(403)
          .json(
            formatApiError(
              'FORBIDDEN',
              { reason: 'google_account_not_authorized' },
              lang,
            ),
          );
        return;
      }

      if (!row.google_sub) {
        ctx.db
          .prepare(`UPDATE staff_users SET google_sub = ? WHERE id = ?`)
          .run(payload.sub, row.id);
      }

      const token = signJwt(
        {
          type: 'staff',
          sub: row.id,
          role: 'manager',
          name: row.name,
          email: row.email ?? normalizedEmail,
        },
        ctx.env.JWT_SECRET,
        STAFF_JWT_TTL_SECONDS,
      );

      writeAuditLog(ctx.db, {
        actorRole: 'manager',
        actorId: row.id,
        action: 'manager_google_login',
        entityType: 'staff_user',
        entityId: row.id,
      });

      res.json({
        token,
        user: {
          id: row.id,
          email: row.email ?? normalizedEmail,
          name: row.name,
          role: 'manager' as const,
        },
      });
    } catch {
      res
        .status(401)
        .json(formatApiError('UNAUTHORIZED', { reason: 'google_verify_failed' }, lang));
    }
  });

  router.post('/auth/kitchen/login', authRateLimit, (req, res) => {
    const lang = getPreferredLanguage(req);
    const parsed = kitchenLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json(
          formatApiError('VALIDATION_ERROR', { issues: parsed.error.flatten() }, lang),
        );
      return;
    }

    const kitchenRows = ctx.db
      .prepare(
        `SELECT * FROM staff_users WHERE role = 'kitchen' AND is_active = 1`,
      )
      .all() as unknown as StaffRow[];

    const matched = kitchenRows.find((row) =>
      verifySecret(parsed.data.pin, row.pin_hash),
    );

    if (!matched) {
      res
        .status(401)
        .json(formatApiError('UNAUTHORIZED', { reason: 'invalid_pin' }, lang));
      return;
    }

    const token = signJwt(
      {
        type: 'staff',
        sub: matched.id,
        role: 'kitchen',
        name: matched.name,
      },
      ctx.env.JWT_SECRET,
      STAFF_JWT_TTL_SECONDS,
    );

    writeAuditLog(ctx.db, {
      actorRole: 'kitchen',
      actorId: matched.id,
      action: 'kitchen_login',
      entityType: 'staff_user',
      entityId: matched.id,
    });

    res.json({
      token,
      user: {
        id: matched.id,
        name: matched.name,
        role: 'kitchen' as const,
      },
    });
  });

  router.get('/auth/me', requireStaff(ctx), (req, res) => {
    res.json({ user: req.staffUser });
  });

  return router;
}
