/**
 * Test helper: a real HTTP server with a fresh in-memory database.
 * Each test file gets its own, so tests never share accounts by accident.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { loadConfig, type Config } from '../config.js';
import { openDb, type Db } from '../db/db.js';
import { registerHttpRoutes } from '../http.js';

export const TEST_FAMILY_CODE = 'TEST-FAMILY-42';
export const TEST_ADMIN_CODE = 'admin-setup-secret';

export interface TestServer {
  baseUrl: string;
  db: Db;
  config: Config;
  /** POST/PUT/GET JSON helper. Returns status and parsed body. */
  request: (
    method: string,
    path: string,
    body?: unknown,
    token?: string,
    headers?: Record<string, string>,
  ) => Promise<{ status: number; body: any; headers: Headers }>; // eslint-disable-line @typescript-eslint/no-explicit-any
  close: () => Promise<void>;
}

export async function startTestServer(env: Record<string, string> = {}): Promise<TestServer> {
  const config = loadConfig({
    NODE_ENV: 'test',
    FAMILY_CODE: TEST_FAMILY_CODE,
    ADMIN_NICKNAMES: 'Stephane,Precious',
    ADMIN_SETUP_CODE: TEST_ADMIN_CODE,
    CLIENT_ORIGINS: 'http://allowed.test',
    TRUST_PROXY: '0',
    ...env,
  });
  const db = await openDb(config);
  const app = express();
  registerHttpRoutes(app, config, db);
  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    baseUrl,
    db,
    config,
    request: async (method, path, body, token, headers = {}) => {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
    },
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.close();
    },
  };
}
