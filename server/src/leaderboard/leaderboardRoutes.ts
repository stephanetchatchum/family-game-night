/**
 *   GET /api/leaderboard?scope=tonight|month|all[&game=check]   (signed-in cousins only)
 */
import { Router } from 'express';
import { gameById } from '@fgn/shared';
import { makeRequireUser } from '../accounts/routes.js';
import type { Db } from '../db/db.js';
import { getLeaderboard } from './leaderboard.js';

export function leaderboardRoutes(db: Db): Router {
  const router = Router();
  router.get('/leaderboard', makeRequireUser(db), async (req, res) => {
    const scope =
      req.query.scope === 'all' ? 'all' : req.query.scope === 'tonight' ? 'tonight' : 'month';
    const game = typeof req.query.game === 'string' ? gameById(req.query.game) : undefined;
    res.json(await getLeaderboard(db, scope, new Date(), game?.id ?? null));
  });
  return router;
}
