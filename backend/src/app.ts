import fs from 'node:fs';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import type { DatabaseSync } from 'node:sqlite';
import { formatApiError } from '@savali/shared';
import { getEnv, resolveDatabasePath, type AppEnv } from './config/env.js';
import { openDatabase } from './db/connection.js';
import { initializeSchema } from './db/schema.js';
import { seedDatabase } from './db/seed.js';
import { createSafeLoggerMiddleware, type AppContext } from './middleware/auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createCustomerRouter } from './routes/customer.js';
import { createKitchenRouter } from './routes/kitchen.js';
import { createManagerRouter } from './routes/manager.js';
import { createPublicRouter } from './routes/public.js';
import { createQrSessionRouter } from './routes/qrSession.js';
import { getPreferredLanguage, SlidingWindowRateLimiter } from './utils/rateLimit.js';
import { SseHub } from './utils/sse.js';

export interface CreateAppOptions {
  dbPath?: string;
  uploadsDir?: string;
  seedOnInit?: boolean;
  envOverrides?: Partial<AppEnv>;
}

export interface AppInstance {
  app: Express;
  db: DatabaseSync;
  sse: SseHub;
  close: () => void;
}

export function createApp(options: CreateAppOptions = {}): AppInstance {
  const baseEnv = getEnv();
  const appEnv: AppEnv = {
    ...baseEnv,
    ...options.envOverrides,
    DATABASE_PATH: options.dbPath
      ? resolveDatabasePath(options.dbPath)
      : baseEnv.DATABASE_PATH,
    UPLOADS_DIR: options.uploadsDir ?? baseEnv.UPLOADS_DIR,
  };

  fs.mkdirSync(appEnv.UPLOADS_DIR, { recursive: true });

  const db = openDatabase(appEnv.DATABASE_PATH);
  initializeSchema(db);

  const shouldSeed =
    options.seedOnInit !== undefined
      ? options.seedOnInit
      : (() => {
          const row = db
            .prepare(`SELECT COUNT(*) AS cnt FROM restaurants`)
            .get() as { cnt: number };
          return (row?.cnt ?? 0) === 0;
        })();

  if (shouldSeed) {
    seedDatabase(db, {
      qrSigningSecret: appEnv.QR_SIGNING_SECRET,
      managerEmail: appEnv.MANAGER_EMAIL,
      managerPassword: appEnv.MANAGER_PASSWORD,
      kitchenPin: appEnv.KITCHEN_PIN,
    });
  }

  const sse = new SseHub();
  const rateLimiter = new SlidingWindowRateLimiter(appEnv.RATE_LIMIT_MAX);
  const ctx: AppContext = {
    db,
    env: appEnv,
    sse,
    rateLimiter,
  };

  const app = express();
  app.disable('x-powered-by');
  app.use(
    cors({
      origin: true,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(createSafeLoggerMiddleware());

  // Static uploads directory
  app.use(
    '/uploads',
    express.static(appEnv.UPLOADS_DIR, {
      fallthrough: false,
      maxAge: '1d',
    }),
  );

  app.use('/api', createPublicRouter(ctx));
  app.use('/api', createAuthRouter(ctx));
  app.use('/api', createQrSessionRouter(ctx));
  app.use('/api', createCustomerRouter(ctx));
  app.use('/api', createKitchenRouter(ctx));
  app.use('/api', createManagerRouter(ctx));

  // 404 handler for unmatched API routes
  app.use('/api', (req, res) => {
    res
      .status(404)
      .json(formatApiError('NOT_FOUND', { path: req.path }, getPreferredLanguage(req)));
  });

  // Global error handler — never leak raw stack traces or SQLite details
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const lang = getPreferredLanguage(req);
    if (err instanceof SyntaxError && 'status' in err) {
      res
        .status(400)
        .json(formatApiError('VALIDATION_ERROR', { reason: 'invalid_json' }, lang));
      return;
    }
    if (process.env.NODE_ENV !== 'test') {
      console.error('[backend] Unhandled error:', err);
    }
    res.status(500).json(formatApiError('INTERNAL_ERROR', {}, lang));
  });

  const close = (): void => {
    sse.close();
    rateLimiter.reset();
    try {
      db.close();
    } catch {
      // Ignore already closed DB
    }
  };

  return { app, db, sse, close };
}
