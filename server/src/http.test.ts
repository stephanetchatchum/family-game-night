import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HealthResponse } from '@fgn/shared';
import { startTestServer, type TestServer } from './testing/testServer.js';

let server: TestServer;

beforeAll(async () => {
  server = await startTestServer();
});

afterAll(() => server.close());

describe('GET /api/health', () => {
  it('reports the server is awake', async () => {
    const res = await server.request('GET', '/api/health');
    expect(res.status).toBe(200);
    const body = res.body as HealthResponse;
    expect(body.ok).toBe(true);
    expect(typeof body.version).toBe('string');
  });

  it('allows our own site (CORS)', async () => {
    const res = await server.request('GET', '/api/health', undefined, undefined, {
      Origin: 'http://allowed.test',
    });
    expect(res.headers.get('access-control-allow-origin')).toBe('http://allowed.test');
  });

  it('does not allow other sites outside development', async () => {
    const res = await server.request('GET', '/api/health', undefined, undefined, {
      Origin: 'http://evil.test',
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('error handling', () => {
  it('answers unknown API paths with a friendly 404', async () => {
    const res = await server.request('GET', '/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('bad_request');
  });

  it('rejects garbled JSON calmly', async () => {
    const res = await fetch(`${server.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    });
    expect(res.status).toBe(400);
  });
});
