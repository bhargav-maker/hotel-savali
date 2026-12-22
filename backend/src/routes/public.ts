import { Router } from 'express';
import {
  getMenuCategoriesWithItems,
  getRestaurantRow,
  mapPublicRestaurant,
} from '../db/queries.js';
import type { AppContext } from '../middleware/auth.js';

export function createPublicRouter(ctx: AppContext): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    ctx.db.prepare('SELECT 1 AS ok').get();
    res.json({
      ok: true,
      db: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/public/restaurant', (_req, res) => {
    const row = getRestaurantRow(ctx.db);
    const restaurant = mapPublicRestaurant(row, {
      turnstileSiteKey: ctx.env.TURNSTILE_SITE_KEY,
      googleOauthEnabled: Boolean(ctx.env.GOOGLE_OAUTH_CLIENT_ID),
    });
    res.json({ restaurant });
  });

  router.get('/public/menu', (_req, res) => {
    const categories = getMenuCategoriesWithItems(ctx.db, false);
    res.json({ categories });
  });

  return router;
}
