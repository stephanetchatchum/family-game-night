import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE, checkGamePoints } from '@fgn/shared';
import { recordAwards } from '../leaderboard/leaderboard.js';
import {
  TEST_ADMIN_CODE,
  TEST_FAMILY_CODE,
  startTestServer,
  type TestServer,
} from '../testing/testServer.js';

let server: TestServer;
let adminToken: string;
let cousin: { id: number; token: string; nickname: string };

async function signup(nickname: string, password: string, extra: Record<string, unknown> = {}) {
  const res = await server.request('POST', '/api/auth/signup', {
    familyCode: TEST_FAMILY_CODE,
    nickname,
    password,
    appearance: DEFAULT_APPEARANCE,
    ...extra,
  });
  return res.body as { token: string; user: { id: number } };
}

const login = (nickname: string, password: string, familyCode = TEST_FAMILY_CODE) =>
  server.request('POST', '/api/auth/login', { familyCode, nickname, password });

beforeAll(async () => {
  server = await startTestServer();
  adminToken = (await signup('Stephane', 'admin-pass-1', { adminCode: TEST_ADMIN_CODE })).token;
  const c = await signup('Bih', 'bih-pass-1');
  cousin = { id: c.user.id, token: c.token, nickname: 'Bih' };
});

afterAll(() => server.close());

describe('admin access', () => {
  it('is refused to cousins who are not admins', async () => {
    const res = await server.request('GET', '/api/admin/users', undefined, cousin.token);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('not_admin');
  });

  it('lists cousins for admins, without password hashes', async () => {
    const res = await server.request('GET', '/api/admin/users', undefined, adminToken);
    expect(res.status).toBe(200);
    expect(res.body.users.map((u: { nickname: string }) => u.nickname)).toEqual([
      'Bih',
      'Stephane',
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|password_hash|passwordHash/);
  });
});

describe('password reset', () => {
  it('gives a temporary password, signs the cousin out, and makes them change it', async () => {
    const reset = await server.request(
      'POST',
      `/api/admin/users/${cousin.id}/reset-password`,
      undefined,
      adminToken,
    );
    const temporary = reset.body.temporaryPassword as string;
    expect(temporary).toMatch(/^[a-z]+-[a-z]+-[a-z]+-\d{2}$/);

    // Old session and old password stop working.
    expect((await server.request('GET', '/api/me', undefined, cousin.token)).status).toBe(401);
    expect((await login('Bih', 'bih-pass-1')).status).toBe(401);

    // The temporary password works, flagged "must change".
    const signedIn = await login('Bih', temporary);
    expect(signedIn.status).toBe(200);
    expect(signedIn.body.user.mustChangePassword).toBe(true);

    // Changing it clears the flag.
    const changed = await server.request(
      'PUT',
      '/api/me/password',
      { currentPassword: temporary, newPassword: 'bih-new-pass' },
      signedIn.body.token,
    );
    expect(changed.status).toBe(200);
    expect(changed.body.user.mustChangePassword).toBeUndefined();
    expect((await login('Bih', 'bih-new-pass')).body.user.mustChangePassword).toBeUndefined();
    cousin.token = changed.body.token;
  });

  it('refuses to change a password without the right current one', async () => {
    const res = await server.request(
      'PUT',
      '/api/me/password',
      { currentPassword: 'wrong', newPassword: 'whatever-123' },
      cousin.token,
    );
    expect(res.status).toBe(401);
  });
});

describe('family code', () => {
  it('shows admins the current code and lets them change it', async () => {
    const current = await server.request('GET', '/api/admin/family-code', undefined, adminToken);
    expect(current.body.familyCode).toBe(TEST_FAMILY_CODE);

    const changed = await server.request(
      'PUT',
      '/api/admin/family-code',
      { familyCode: 'NEW-FIRE-99' },
      adminToken,
    );
    expect(changed.status).toBe(200);

    const oldCode = await server.request('POST', '/api/family-code', {
      familyCode: TEST_FAMILY_CODE,
    });
    expect(oldCode.status).toBe(403);
    const newCode = await server.request('POST', '/api/family-code', { familyCode: 'new fire 99' });
    expect(newCode.status).toBe(200);
  });

  it('rejects codes that are too short or have odd characters', async () => {
    for (const familyCode of ['abc', 'no<html>here']) {
      const res = await server.request('PUT', '/api/admin/family-code', { familyCode }, adminToken);
      expect(res.status).toBe(400);
    }
  });
});

describe('leaderboard reset and admin log', () => {
  it('resets the month and records who did what', async () => {
    await recordAwards(server.db, 'check', checkGamePoints([cousin.id]));
    const reset = await server.request(
      'POST',
      '/api/admin/leaderboard/reset-month',
      undefined,
      adminToken,
    );
    expect(reset.body.cleared).toBeGreaterThan(0);

    const log = await server.request('GET', '/api/admin/log', undefined, adminToken);
    const actions = log.body.entries.map((e: { action: string }) => e.action);
    expect(actions).toEqual([
      'reset monthly leaderboard',
      'changed the family code',
      'reset password',
    ]);
    expect(log.body.entries[0].admin).toBe('Stephane');
    expect(JSON.stringify(log.body)).not.toContain('NEW-FIRE-99'); // secrets aren't logged
  });
});
