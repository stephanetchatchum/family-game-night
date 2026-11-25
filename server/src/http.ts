/**
 * Plain HTTP routes (everything that is not a live game room).
 * Milestone 1 only has the health check; accounts and admin routes come next.
 */
import type { Application, NextFunction, Request, Response } from 'express';
import type { HealthResponse } from '@fgn/shared';
import type { Config } from './config.js';
import { SERVER_VERSION } from './version.js';

const startedAt = Date.now();

/**
 * CORS: the website (Cloudflare Pages) and this server (Render) live on different
 * domains, so the browser asks permission first. We only say yes to our own site.
 */
function allowOurSite(config: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && config.clientOrigins.includes(origin)) {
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

export function registerHttpRoutes(app: Application, config: Config): void {
  app.disable('x-powered-by');
  app.use('/api', allowOurSite(config));

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = {
      ok: true,
      version: SERVER_VERSION,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    };
    // Never cache: the client uses this to find out if the server is awake right now.
    res.setHeader('Cache-Control', 'no-store');
    res.json(body);
  });
}
