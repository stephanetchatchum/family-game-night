/**
 *   GET /api/leaderboard?scope=month|all   (signed-in cousins only)
 */
import { Router } from 'express';
import { makeRequireUser } from '../accounts/routes.js';
import type { Db } from '../db/db.js';
import { getLeaderboard } from './leaderboard.js';

export function leaderboardRoutes(db: Db): Router {
  const router = Router();
  router.get('/leaderboard', makeRequireUser(db), async (req, res) => {
    const scope = req.query.scope === 'all' ? 'all' : 'month';
    res.json(await getLeaderboard(db, scope));
  });
  return router;
}
