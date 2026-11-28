/**
 * Admin tools (Stephane, Precious, Andin only). Every route checks on the server
 * that the signed-in cousin is an admin; hiding buttons alone wouldn't be safe.
 *
 *   GET  /api/admin/users                      everyone, for the list
 *   POST /api/admin/users/:id/reset-password   new temporary password
 *   POST /api/admin/leaderboard/reset-month    start this month's board from zero
 *   GET  /api/admin/family-code                the current family code
 *   PUT  /api/admin/family-code                change it
 *   GET  /api/admin/log                        what admins did recently
 */
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { AdminLogEntry, ChatReport, ResetPasswordResponse } from '@fgn/shared';
import { hashPassword } from '../accounts/passwords.js';
import { makeRequireUser, sendError } from '../accounts/routes.js';
import { deleteAllSessions } from '../accounts/sessions.js';
import { findUserById, listUsersForAdmin, setPassword } from '../accounts/users.js';
import type { Db, Queryable } from '../db/db.js';
import { resetMonth } from '../leaderboard/leaderboard.js';
import type { FamilyCode } from './familyCode.js';
import { temporaryPassword } from './tempPassword.js';

const familyCodeBody = z.object({
  familyCode: z
    .string()
    .trim()
    .min(6, 'The family code needs at least 6 characters.')
    .max(40, 'The family code can be at most 40 characters.')
    .regex(/^[A-Za-z0-9 -]+$/, 'Use letters, numbers, spaces and dashes only.'),
});

async function logAction(db: Queryable, adminId: number, action: string, detail = '') {
  await db.query('INSERT INTO admin_log (admin_id, action, detail) VALUES ($1, $2, $3)', [
    adminId,
    action,
    detail,
  ]);
}

export function adminRoutes(db: Db, codeStore: FamilyCode): Router {
  const router = Router();
  const requireUser = makeRequireUser(db);
  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    if (!req.user?.isAdmin) {
      sendError(res, 403, 'not_admin', 'Only admins can do that.');
      return;
    }
    next();
  };
  router.use('/admin', requireUser, requireAdmin);

  router.get('/admin/users', async (_req, res) => {
    res.json({ users: await listUsersForAdmin(db) });
  });

  router.post('/admin/users/:id/reset-password', async (req, res) => {
    const id = Number(req.params.id);
    const target = Number.isInteger(id) ? await findUserById(db, id) : null;
    if (!target) return sendError(res, 404, 'bad_request', 'That cousin was not found.');
    const temporary = temporaryPassword();
    await setPassword(db, target.id, await hashPassword(temporary), true);
    await deleteAllSessions(db, target.id); // signed out everywhere
    await logAction(db, req.user!.id, 'reset password', target.nickname);
    const body: ResetPasswordResponse = { temporaryPassword: temporary };
    res.json(body);
  });

  router.post('/admin/leaderboard/reset-month', async (req, res) => {
    const cleared = await resetMonth(db);
    await logAction(db, req.user!.id, 'reset monthly leaderboard', `${cleared} awards cleared`);
    res.json({ cleared });
  });

  router.get('/admin/family-code', async (_req, res) => {
    res.json({ familyCode: await codeStore.current() });
  });

  router.put('/admin/family-code', async (req, res) => {
    const body = familyCodeBody.safeParse(req.body);
    if (!body.success) {
      return sendError(res, 400, 'bad_request', body.error.issues[0]?.message ?? 'Invalid code.');
    }
    await codeStore.change(body.data.familyCode);
    // The code itself isn't logged: the log is for "who did what", not for secrets.
    await logAction(db, req.user!.id, 'changed the family code');
    res.json({ familyCode: await codeStore.current() });
  });

  router.get('/admin/reports', async (_req, res) => {
    const { rows } = await db.query<{
      id: number;
      reporter: string | null;
      reported: string | null;
      message_text: string;
      created_at: Date;
    }>(
      `SELECT r.id, a.nickname AS reporter, b.nickname AS reported, r.message_text, r.created_at
       FROM reports r
       LEFT JOIN users a ON a.id = r.reporter_id
       LEFT JOIN users b ON b.id = r.reported_user_id
       WHERE r.resolved_at IS NULL
       ORDER BY r.id DESC LIMIT 50`,
    );
    const reports: ChatReport[] = rows.map((r) => ({
      id: r.id,
      reporter: r.reporter,
      reported: r.reported,
      text: r.message_text,
      createdAt: new Date(r.created_at).toISOString(),
    }));
    res.json({ reports });
  });

  router.post('/admin/reports/:id/resolve', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return sendError(res, 400, 'bad_request', 'Unknown report.');
    await db.query('UPDATE reports SET resolved_at = now(), resolved_by = $2 WHERE id = $1', [
      id,
      req.user!.id,
    ]);
    await logAction(db, req.user!.id, 'resolved a chat report', `#${id}`);
    res.json({ ok: true });
  });

  router.get('/admin/log', async (_req, res) => {
    const { rows } = await db.query<{
      id: number;
      nickname: string | null;
      action: string;
      detail: string;
      created_at: Date;
    }>(
      `SELECT l.id, u.nickname, l.action, l.detail, l.created_at
       FROM admin_log l LEFT JOIN users u ON u.id = l.admin_id
       ORDER BY l.id DESC LIMIT 30`,
    );
    const entries: AdminLogEntry[] = rows.map((r) => ({
      id: r.id,
      admin: r.nickname,
      action: r.action,
      detail: r.detail,
      createdAt: new Date(r.created_at).toISOString(),
    }));
    res.json({ entries });
  });

  return router;
}
