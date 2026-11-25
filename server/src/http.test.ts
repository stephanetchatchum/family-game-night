import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HealthResponse } from '@fgn/shared';
import { loadConfig } from './config.js';
import { registerHttpRoutes } from './http.js';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  registerHttpRoutes(
    app,
    loadConfig({ FAMILY_CODE: 'TEST-CODE-123', CLIENT_ORIGINS: 'http://allowed.test' }),
  );
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve)); // 0 = any free port
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('GET /api/health', () => {
  it('reports the server is awake', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as HealthResponse;
    expect(body.ok).toBe(true);
    expect(typeof body.version).toBe('string');
  });

  it('allows our own site (CORS)', async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://allowed.test' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBe('http://allowed.test');
  });

  it('does not allow other sites', async () => {
    const res = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'http://evil.test' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});
