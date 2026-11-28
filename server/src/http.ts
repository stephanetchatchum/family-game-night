/**
 * Plain HTTP routes (everything that is not a live game room):
 * the health check and the account routes.
 */
import express, { type Application, type NextFunction, type Request, type Response } from 'express';
import type { HealthResponse } from '@fgn/shared';
import { accountRoutes, sendError } from './accounts/routes.js';
import type { Config } from './config.js';
import type { Db } from './db/db.js';
import { SERVER_VERSION } from './version.js';
import { devRoutes } from './leaderboard/devRoutes.js';
import { leaderboardRoutes } from './leaderboard/leaderboardRoutes.js';
import { adminRoutes } from './admin/adminRoutes.js';
import { FamilyCode } from './admin/familyCode.js';
import { voiceRoutes } from './voice/voiceRoutes.js';
import { disabledVoice, type VoiceService } from './voice/voiceService.js';

const startedAt = Date.now();

/**
 * CORS: the website (Cloudflare Pages) and this server (Render) live on different
 * domains, so the browser asks permission first. We only say yes to our own site.
 * In development we allow any origin, so phones on your Wi-Fi can test the laptop.
 */
function allowOurSite(config: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    const allowed =
      origin && (config.env === 'development' || config.clientOrigins.includes(origin));
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  };
}

export function registerHttpRoutes(
  app: Application,
  config: Config,
  db: Db,
  voice: VoiceService = disabledVoice,
): void {
  app.disable('x-powered-by');
  // Behind Render's proxy, this makes req.ip the cousin's real address (for rate limits).
  app.set('trust proxy', config.trustProxy);
  app.use('/api', allowOurSite(config));
  app.use('/api', express.json({ limit: '10kb' })); // small limit: our requests are tiny
  // Account responses are private: never let a browser or proxy cache them.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = {
      ok: true,
      version: SERVER_VERSION,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    };
    res.json(body);
  });

  const codeStore = new FamilyCode(db, config.familyCodeDisplay);
  app.use('/api', accountRoutes(config, db, codeStore));
  app.use('/api', adminRoutes(db, codeStore));
  app.use('/api', voiceRoutes(db, voice));
  app.use('/api', leaderboardRoutes(db));
  // Pretend games for trying the leaderboard locally. Never on the real site.
  if (config.env === 'development' && !config.databaseUrl) app.use('/api', devRoutes(db));

  app.use('/api', (_req: Request, res: Response) => {
    sendError(res, 404, 'bad_request', 'Not found.');
  });

  // Last resort: log the real error for us, show a calm message to the cousin.
  app.use('/api', (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if ((error as { type?: string }).type === 'entity.parse.failed') {
      sendError(res, 400, 'bad_request', 'That request was garbled. Try again.');
      return;
    }
    if ((error as { type?: string }).type === 'entity.too.large') {
      sendError(res, 413 as number, 'bad_request', 'That request was too big.');
      return;
    }
    console.error(error);
    sendError(res, 500, 'server_error', 'Something went wrong on our side. Try again in a moment.');
  });
}
