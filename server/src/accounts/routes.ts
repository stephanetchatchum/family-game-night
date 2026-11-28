/**
 * Account routes:
 *   POST /api/family-code     check the family code (first screen)
 *   POST /api/auth/signup     create an account (needs the family code)
 *   POST /api/auth/login      sign in (needs the family code)
 *   POST /api/auth/logout     sign out this device
 *   GET  /api/me              who am I?
 *   PUT  /api/me/appearance   save my character
 */
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  cleanNickname,
  nicknameKey,
  randomAppearance,
  sanitizeAppearance,
  validateNickname,
  validatePassword,
  type ApiErrorCode,
  type AuthResponse,
  type PublicUser,
} from '@fgn/shared';
import type { Config } from '../config.js';
import { isUniqueViolation, type Db } from '../db/db.js';
import { dummyPasswordCheck, hashPassword, verifyPassword } from './passwords.js';
import { RateLimiter } from './rateLimit.js';
import { secretsMatch, sha256 } from './secrets.js';
import { createSession, deleteAllSessions, deleteSession, userForToken } from './sessions.js';
import type { FamilyCode } from '../admin/familyCode.js';
import {
  createUser,
  findUserById,
  findUserByNicknameKey,
  setPassword,
  toPublic,
  touchLastSeen,
  updateAppearance,
} from './users.js';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** Send a friendly error the website can show as-is. */
export function sendError(res: Response, status: number, code: ApiErrorCode, message: string) {
  res.status(status).json({ error: { code, message } });
}

/** Read "Authorization: Bearer <token>". */
function bearerToken(req: Request): string | null {
  const header = req.headers.authorization ?? '';
  const match = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(header);
  return match ? match[1]! : null;
}

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by requireUser for signed-in requests. */
    user?: PublicUser;
  }
}

/**
 * Middleware: only lets signed-in cousins through, and puts them in `req.user`.
 * Express 5 passes errors from async handlers to the error handler automatically.
 */
export function makeRequireUser(db: Db) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = bearerToken(req);
    const user = token ? await userForToken(db, token) : null;
    if (!user) {
      sendError(res, 401, 'not_signed_in', 'Please sign in again.');
      return;
    }
    req.user = toPublic(user);
    next();
  };
}

// Request bodies. Strings are length-capped so nobody can send megabytes of text.
const familyCodeBody = z.object({ familyCode: z.string().max(100) });
const signupBody = z.object({
  familyCode: z.string().max(100),
  nickname: z.string().max(100),
  password: z.string().max(200),
  appearance: z.unknown().optional(),
  adminCode: z.string().max(200).optional(),
});
const loginBody = z.object({
  familyCode: z.string().max(100),
  nickname: z.string().max(100),
  password: z.string().max(200),
});
const appearanceBody = z.object({ appearance: z.unknown() });
const changePasswordBody = z.object({
  currentPassword: z.string().max(200),
  newPassword: z.string().max(200),
});

export function accountRoutes(config: Config, db: Db, codeStore: FamilyCode): Router {
  const router = Router();

  // Guessing limits. Per IP for the family code; per IP and per nickname for passwords.
  const familyCodeLimiter = new RateLimiter(10, FIFTEEN_MINUTES);
  const loginIpLimiter = new RateLimiter(20, FIFTEEN_MINUTES);
  const loginNameLimiter = new RateLimiter(8, FIFTEEN_MINUTES);
  // Caps new accounts per network. High enough for a family gathering sharing one Wi-Fi.
  const signupLimiter = new RateLimiter(20, 4 * FIFTEEN_MINUTES);
  const adminNicknameKeys = new Set(config.adminNicknames.map(nicknameKey));

  const ipKey = (req: Request) => `ip:${req.ip ?? 'unknown'}`;

  /** Checks the family code with rate limiting. Sends the error itself and returns false if wrong. */
  async function checkFamilyCode(req: Request, res: Response, code: string): Promise<boolean> {
    if (familyCodeLimiter.isBlocked(ipKey(req))) {
      sendError(res, 429, 'too_many_attempts', 'Too many tries. Wait 15 minutes and try again.');
      return false;
    }
    if (!(await codeStore.matches(code))) {
      familyCodeLimiter.recordFailure(ipKey(req));
      sendError(
        res,
        403,
        'wrong_family_code',
        "That family code isn't right. Check the WhatsApp group.",
      );
      return false;
    }
    return true;
  }

  const requireUser = makeRequireUser(db);

  router.post('/family-code', async (req, res) => {
    const body = familyCodeBody.safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'bad_request', 'Enter the family code.');
    if (!(await checkFamilyCode(req, res, body.data.familyCode))) return;
    res.json({ ok: true });
  });

  router.post('/auth/signup', async (req, res) => {
    const body = signupBody.safeParse(req.body);
    if (!body.success)
      return sendError(res, 400, 'bad_request', 'Something was missing. Try again.');
    const { familyCode, password, adminCode } = body.data;
    if (!(await checkFamilyCode(req, res, familyCode))) return;
    if (signupLimiter.isBlocked(ipKey(req))) {
      return sendError(
        res,
        429,
        'too_many_attempts',
        'Lots of new accounts just now. Try again in an hour.',
      );
    }

    const nicknameCheck = validateNickname(body.data.nickname);
    if (!nicknameCheck.ok) return sendError(res, 400, 'bad_request', nicknameCheck.reason);
    const passwordCheck = validatePassword(password);
    if (!passwordCheck.ok) return sendError(res, 400, 'bad_request', passwordCheck.reason);

    const nickname = cleanNickname(body.data.nickname);
    const key = nicknameKey(nickname);

    // Admin nicknames need the admin setup code, so nobody else can claim them.
    const isAdmin = adminNicknameKeys.has(key);
    if (isAdmin) {
      const allowed =
        config.adminSetupCode !== null &&
        adminCode !== undefined &&
        secretsMatch(adminCode, config.adminSetupCode);
      if (!allowed) {
        familyCodeLimiter.recordFailure(ipKey(req)); // also slows guessing of the admin code
        return sendError(
          res,
          403,
          'nickname_reserved',
          'That nickname is reserved for an admin. Pick another one.',
        );
      }
    }

    const appearance =
      body.data.appearance !== undefined
        ? sanitizeAppearance(body.data.appearance)
        : randomAppearance(parseInt(sha256(key).slice(0, 8), 16));

    try {
      const user = await createUser(db, {
        nickname,
        nicknameKey: key,
        passwordHash: await hashPassword(password),
        isAdmin,
        appearance,
      });
      signupLimiter.recordFailure(ipKey(req)); // counts every new account, not just failures
      const response: AuthResponse = {
        token: await createSession(db, user.id),
        user: toPublic(user),
      };
      res.status(201).json(response);
    } catch (error) {
      if (isUniqueViolation(error)) {
        return sendError(res, 409, 'nickname_taken', 'That nickname is taken. Try another one.');
      }
      throw error;
    }
  });

  router.post('/auth/login', async (req, res) => {
    const body = loginBody.safeParse(req.body);
    if (!body.success)
      return sendError(res, 400, 'bad_request', 'Enter your nickname and password.');
    if (!(await checkFamilyCode(req, res, body.data.familyCode))) return;

    const key = nicknameKey(body.data.nickname);
    const nameKey = `name:${key}`;
    if (loginIpLimiter.isBlocked(ipKey(req)) || loginNameLimiter.isBlocked(nameKey)) {
      return sendError(
        res,
        429,
        'too_many_attempts',
        'Too many wrong tries. Wait 15 minutes, or ask an admin to reset your password.',
      );
    }

    const user = await findUserByNicknameKey(db, key);
    const passwordOk = user
      ? await verifyPassword(user.passwordHash, body.data.password)
      : await dummyPasswordCheck(body.data.password); // same timing either way

    if (!user || !passwordOk) {
      loginIpLimiter.recordFailure(ipKey(req));
      loginNameLimiter.recordFailure(nameKey);
      // Same message for both cases, so it doesn't reveal which nicknames exist.
      return sendError(res, 401, 'wrong_login', "That nickname and password don't match.");
    }

    loginNameLimiter.reset(nameKey);
    await touchLastSeen(db, user.id);
    const response: AuthResponse = {
      token: await createSession(db, user.id),
      user: toPublic(user),
    };
    res.json(response);
  });

  router.post('/auth/logout', async (req, res) => {
    const token = bearerToken(req);
    if (token) await deleteSession(db, token);
    res.json({ ok: true });
  });

  router.get('/me', requireUser, (req, res) => {
    res.json({ user: req.user });
  });

  // Change my own password (also required after an admin reset).
  router.put('/me/password', requireUser, async (req, res) => {
    const body = changePasswordBody.safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'bad_request', 'Fill in both passwords.');
    const limitKey = `pw:${req.user!.id}`;
    if (loginNameLimiter.isBlocked(limitKey)) {
      return sendError(res, 429, 'too_many_attempts', 'Too many wrong tries. Wait 15 minutes.');
    }
    const user = await findUserById(db, req.user!.id);
    if (!user || !(await verifyPassword(user.passwordHash, body.data.currentPassword))) {
      loginNameLimiter.recordFailure(limitKey);
      return sendError(res, 401, 'wrong_login', "Your current password isn't right.");
    }
    const check = validatePassword(body.data.newPassword);
    if (!check.ok) return sendError(res, 400, 'bad_request', check.reason);
    if (body.data.newPassword === body.data.currentPassword) {
      return sendError(res, 400, 'bad_request', 'Choose a password different from the old one.');
    }
    await setPassword(db, user.id, await hashPassword(body.data.newPassword), false);
    // Sign out every other device, then give this one a fresh session.
    await deleteAllSessions(db, user.id);
    const { mustChangePassword: _done, ...rest } = req.user!;
    const response: AuthResponse = { token: await createSession(db, user.id), user: rest };
    res.json(response);
  });

  router.put('/me/appearance', requireUser, async (req, res) => {
    const body = appearanceBody.safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'bad_request', 'Nothing to save.');
    const appearance = sanitizeAppearance(body.data.appearance);
    await updateAppearance(db, req.user!.id, appearance);
    res.json({ user: { ...req.user!, appearance } });
  });

  return router;
}
