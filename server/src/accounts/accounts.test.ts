import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE } from '@fgn/shared';
import {
  TEST_ADMIN_CODE,
  TEST_FAMILY_CODE,
  startTestServer,
  type TestServer,
} from '../testing/testServer.js';

let server: TestServer;

beforeAll(async () => {
  server = await startTestServer();
});

afterAll(() => server.close());

/** Unique-ish nickname per test so tests don't collide. */
let counter = 0;
const nick = (base = 'Cousin') => `${base}${++counter}`;

function signup(overrides: Record<string, unknown> = {}) {
  return server.request('POST', '/api/auth/signup', {
    familyCode: TEST_FAMILY_CODE,
    nickname: nick(),
    password: 'secret123',
    ...overrides,
  });
}

describe('family code', () => {
  it('accepts the right code, forgiving case and dashes', async () => {
    const res = await server.request('POST', '/api/family-code', {
      familyCode: ' test family 42 ',
    });
    expect(res.status).toBe(200);
  });

  it('rejects a wrong code', async () => {
    const res = await server.request('POST', '/api/family-code', { familyCode: 'nope-nope' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('wrong_family_code');
  });

  it('blocks guessing after 10 wrong tries', async () => {
    const guesser = await startTestServer(); // fresh limits
    try {
      for (let i = 0; i < 10; i++) {
        await guesser.request('POST', '/api/family-code', { familyCode: `guess-${i}` });
      }
      const blocked = await guesser.request('POST', '/api/family-code', {
        familyCode: TEST_FAMILY_CODE,
      });
      expect(blocked.status).toBe(429);
    } finally {
      await guesser.close();
    }
  });
});

describe('sign up', () => {
  it('creates an account and returns a working token', async () => {
    const nickname = nick('Bih');
    const res = await signup({ nickname });
    expect(res.status).toBe(201);
    expect(res.body.user.nickname).toBe(nickname);
    expect(res.body.user.isAdmin).toBe(false);
    expect(res.body.user).not.toHaveProperty('passwordHash');
    expect(typeof res.body.token).toBe('string');

    const me = await server.request('GET', '/api/me', undefined, res.body.token);
    expect(me.status).toBe(200);
    expect(me.body.user.nickname).toBe(nickname);
  });

  it('needs the family code', async () => {
    const res = await signup({ familyCode: 'wrong-code' });
    expect(res.status).toBe(403);
  });

  it('refuses a taken nickname, ignoring capital letters', async () => {
    const nickname = nick('Ebai');
    expect((await signup({ nickname })).status).toBe(201);
    const again = await signup({ nickname: nickname.toUpperCase() });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('nickname_taken');
  });

  it('checks nickname and password rules', async () => {
    expect((await signup({ nickname: 'A' })).status).toBe(400);
    expect((await signup({ password: '123' })).status).toBe(400);
  });

  it('never stores the password in plain text', async () => {
    const nickname = nick('Mbah');
    await signup({ nickname, password: 'plain-text-check' });
    const { rows } = await server.db.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE nickname = $1',
      [nickname],
    );
    expect(rows[0]!.password_hash).toMatch(/^\$argon2id\$/);
    expect(rows[0]!.password_hash).not.toContain('plain-text-check');
  });

  it('saves the chosen character, replacing invalid options', async () => {
    const res = await signup({
      appearance: { ...DEFAULT_APPEARANCE, hairStyle: 'locs', outfit: 'spacesuit' },
    });
    expect(res.body.user.appearance.hairStyle).toBe('locs');
    expect(res.body.user.appearance.outfit).toBe(DEFAULT_APPEARANCE.outfit);
  });

  it('gives a random character when none is chosen', async () => {
    const res = await signup();
    expect(res.body.user.appearance.v).toBe(1);
  });
});

describe('admin nicknames', () => {
  it('are reserved without the admin setup code', async () => {
    const res = await signup({ nickname: 'stephane' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('nickname_reserved');
  });

  it('are reserved with a wrong admin setup code', async () => {
    const res = await signup({ nickname: 'Precious', adminCode: 'not-the-code' });
    expect(res.status).toBe(403);
  });

  it('make the account an admin with the right code', async () => {
    const res = await signup({ nickname: 'Stephane', adminCode: TEST_ADMIN_CODE });
    expect(res.status).toBe(201);
    expect(res.body.user.isAdmin).toBe(true);
  });

  it('cannot be claimed at all when no admin setup code is configured', async () => {
    const noCode = await startTestServer({ ADMIN_SETUP_CODE: '' });
    try {
      const res = await noCode.request('POST', '/api/auth/signup', {
        familyCode: TEST_FAMILY_CODE,
        nickname: 'Precious',
        password: 'secret123',
        adminCode: '',
      });
      expect(res.status).toBe(403);
    } finally {
      await noCode.close();
    }
  });
});

describe('log in and out', () => {
  it('logs in with the right password', async () => {
    const nickname = nick('Andin');
    await signup({ nickname, password: 'right-pass' });
    const res = await server.request('POST', '/api/auth/login', {
      familyCode: TEST_FAMILY_CODE,
      nickname: nickname.toLowerCase(), // nickname case doesn't matter
      password: 'right-pass',
    });
    expect(res.status).toBe(200);
    expect(res.body.user.nickname).toBe(nickname);
  });

  it('gives the same message for a wrong password and an unknown nickname', async () => {
    const nickname = nick('Nkeng');
    await signup({ nickname, password: 'right-pass' });
    const wrongPassword = await server.request('POST', '/api/auth/login', {
      familyCode: TEST_FAMILY_CODE,
      nickname,
      password: 'wrong-pass',
    });
    const unknownName = await server.request('POST', '/api/auth/login', {
      familyCode: TEST_FAMILY_CODE,
      nickname: 'NobodyCalledThis',
      password: 'wrong-pass',
    });
    expect(wrongPassword.status).toBe(401);
    expect(unknownName.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownName.body.error.message);
  });

  it('locks a nickname after 8 wrong passwords', async () => {
    const nickname = nick('Ayuk');
    await signup({ nickname, password: 'right-pass' });
    const attempt = (password: string) =>
      server.request('POST', '/api/auth/login', {
        familyCode: TEST_FAMILY_CODE,
        nickname,
        password,
      });
    for (let i = 0; i < 8; i++) expect((await attempt(`wrong-${i}`)).status).toBe(401);
    // Even the right password is refused while locked.
    expect((await attempt('right-pass')).status).toBe(429);
  });

  it('logging out makes the token stop working', async () => {
    const { body } = await signup();
    expect((await server.request('GET', '/api/me', undefined, body.token)).status).toBe(200);
    await server.request('POST', '/api/auth/logout', undefined, body.token);
    expect((await server.request('GET', '/api/me', undefined, body.token)).status).toBe(401);
  });

  it('rejects missing or made-up tokens', async () => {
    expect((await server.request('GET', '/api/me')).status).toBe(401);
    expect(
      (await server.request('GET', '/api/me', undefined, 'made-up-token-made-up-token')).status,
    ).toBe(401);
  });
});

describe('character', () => {
  it('saves a new look, cleaning invalid options', async () => {
    const { body } = await signup();
    const res = await server.request(
      'PUT',
      '/api/me/appearance',
      { appearance: { ...DEFAULT_APPEARANCE, accessory: 'headphones', skinTone: 'purple' } },
      body.token,
    );
    expect(res.status).toBe(200);
    expect(res.body.user.appearance.accessory).toBe('headphones');
    expect(res.body.user.appearance.skinTone).toBe(DEFAULT_APPEARANCE.skinTone);

    const me = await server.request('GET', '/api/me', undefined, body.token);
    expect(me.body.user.appearance.accessory).toBe('headphones');
  });

  it('needs to be signed in', async () => {
    const res = await server.request('PUT', '/api/me/appearance', {
      appearance: DEFAULT_APPEARANCE,
    });
    expect(res.status).toBe(401);
  });
});
