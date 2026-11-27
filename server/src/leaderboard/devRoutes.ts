/**
 * DEVELOPMENT ONLY: fill the local leaderboard with pretend games, so the page can be
 * tried before Check Game exists. Never registered in production or with a real
 * (Neon) database.
 *
 *   POST /api/dev/demo-games
 */
import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { checkGamePoints, nicknameKey, randomAppearance } from '@fgn/shared';
import { makeRequireUser } from '../accounts/routes.js';
import { createUser, findUserByNicknameKey } from '../accounts/users.js';
import type { Db } from '../db/db.js';
import { recordAwards } from './leaderboard.js';

const PRETEND = ['Demo Bih', 'Demo Ebai', 'Demo Nkeng', 'Demo Ayuk', 'Demo Manka'];

export function devRoutes(db: Db): Router {
  const router = Router();
  router.post('/dev/demo-games', makeRequireUser(db), async (req, res) => {
    const ids = [req.user!.id];
    for (const [i, nickname] of PRETEND.entries()) {
      const key = nicknameKey(nickname);
      const existing = await findUserByNicknameKey(db, key);
      const user =
        existing ??
        (await createUser(db, {
          nickname,
          nicknameKey: key,
          passwordHash: `demo-account-no-login-${randomBytes(8).toString('hex')}`,
          isAdmin: false,
          appearance: randomAppearance(i * 7919 + 13),
        }));
      ids.push(user.id);
    }
    // Five pretend Check Game rounds with shuffled finishing orders.
    for (let game = 0; game < 5; game++) {
      const order = [...ids].sort(() => Math.random() - 0.5).slice(0, 3 + (game % 3));
      await recordAwards(db, 'check', checkGamePoints(order, game === 4));
    }
    res.json({ ok: true });
  });
  return router;
}
