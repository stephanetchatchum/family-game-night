import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE, checkGamePoints } from '@fgn/shared';
import { createUser } from '../accounts/users.js';
import { startTestServer, type TestServer } from '../testing/testServer.js';
import { getLeaderboard, recordAwards, resetMonth } from './leaderboard.js';

let server: TestServer;
const ids: Record<string, number> = {};
const NOV = new Date('2026-11-15T12:00:00Z');
const OCT = new Date('2026-10-15T12:00:00Z');

beforeAll(async () => {
  server = await startTestServer();
  for (const name of ['Bih', 'Ebai', 'Nkeng', 'Ayuk']) {
    const user = await createUser(server.db, {
      nickname: name,
      nicknameKey: name.toLowerCase(),
      passwordHash: 'x',
      isAdmin: false,
      appearance: DEFAULT_APPEARANCE,
    });
    ids[name] = user.id;
  }
  const { Bih, Ebai, Nkeng, Ayuk } = ids as Record<string, number>;
  // October: Ayuk wins once.
  await recordAwards(server.db, 'check', checkGamePoints([Ayuk!, Bih!]), { now: OCT });
  // November: Bih wins twice, Ebai once; Nkeng plays every game without winning.
  await recordAwards(server.db, 'check', checkGamePoints([Bih!, Ebai!, Nkeng!]), { now: NOV });
  await recordAwards(server.db, 'check', checkGamePoints([Bih!, Nkeng!, Ebai!]), { now: NOV });
  await recordAwards(server.db, 'check', checkGamePoints([Ebai!, Nkeng!]), { now: NOV });
});

afterAll(() => server.close());

describe('leaderboard', () => {
  it('ranks the month by points', async () => {
    const board = await getLeaderboard(server.db, 'month', NOV);
    expect(board.season).toBe('2026-11');
    expect(board.rows.map((r) => r.nickname)).toEqual(['Bih', 'Ebai', 'Nkeng']);
    expect(board.rows[0]!.rank).toBe(1);
  });

  it('includes everyone who played, even without wins', async () => {
    const board = await getLeaderboard(server.db, 'month', NOV);
    const nkeng = board.rows.find((r) => r.nickname === 'Nkeng')!;
    expect(nkeng.points).toBeGreaterThan(0);
    expect(nkeng.gamesPlayed).toBe(3);
  });

  it('"tonight" counts only the last 12 hours', async () => {
    const now = new Date();
    const before = await getLeaderboard(server.db, 'tonight', now);
    const ayukBefore = before.rows.find((r) => r.nickname === 'Ayuk')?.points ?? 0;
    // Saved in another month's season so the monthly tests below aren't affected.
    await recordAwards(server.db, 'check', [{ userId: ids.Ayuk!, reason: 'played', points: 4 }], {
      now: new Date('2027-06-15T12:00:00Z'),
    });
    const tonight = await getLeaderboard(server.db, 'tonight', now);
    expect(tonight.scope).toBe('tonight');
    expect(tonight.rows.find((r) => r.nickname === 'Ayuk')!.points).toBe(ayukBefore + 4);
    const later = await getLeaderboard(
      server.db,
      'tonight',
      new Date(now.getTime() + 13 * 3600_000),
    );
    expect(later.rows).toEqual([]);
  });

  it('narrows to one game', async () => {
    const DEC = new Date('2026-12-15T12:00:00Z');
    await recordAwards(server.db, 'cochon', [{ userId: ids.Nkeng!, reason: 'played', points: 7 }], {
      now: DEC,
    });
    await recordAwards(server.db, 'check', [{ userId: ids.Bih!, reason: 'played', points: 5 }], {
      now: DEC,
    });
    const cochon = await getLeaderboard(server.db, 'month', DEC, 'cochon');
    expect(cochon.game).toBe('cochon');
    expect(cochon.rows.map((r) => [r.nickname, r.points])).toEqual([['Nkeng', 7]]);
    const both = await getLeaderboard(server.db, 'month', DEC);
    expect(both.game).toBeNull();
    expect(both.rows.map((r) => r.nickname)).toEqual(['Nkeng', 'Bih']);
  });

  it('gives monthly titles, sharing them on ties', async () => {
    const board = await getLeaderboard(server.db, 'month', NOV);
    const titlesOf = (name: string) => board.rows.find((r) => r.nickname === name)!.titles;
    expect(titlesOf('Bih')).toContain('check-champion');
    expect(titlesOf('Ebai')).not.toContain('check-champion');
    // Ebai and Nkeng both played 3 games, Bih 2: they share "Always at the Fire".
    expect(titlesOf('Ebai')).toContain('always-at-the-fire');
    expect(titlesOf('Nkeng')).toContain('always-at-the-fire');
  });

  it('keeps other months out of the monthly board but in all-time', async () => {
    const month = await getLeaderboard(server.db, 'month', NOV);
    expect(month.rows.some((r) => r.nickname === 'Ayuk')).toBe(false);
    const all = await getLeaderboard(server.db, 'all', NOV);
    expect(all.rows.some((r) => r.nickname === 'Ayuk')).toBe(true);
  });

  it('is served to signed-in cousins only', async () => {
    expect((await server.request('GET', '/api/leaderboard')).status).toBe(401);
  });
});

describe('monthly reset (admin tool)', () => {
  it('empties the month board but keeps all-time points', async () => {
    const before = await getLeaderboard(server.db, 'all', NOV);
    const cleared = await resetMonth(server.db, NOV);
    expect(cleared).toBeGreaterThan(0);
    expect((await getLeaderboard(server.db, 'month', NOV)).rows).toEqual([]);
    const after = await getLeaderboard(server.db, 'all', NOV);
    expect(after.rows.map((r) => r.points)).toEqual(before.rows.map((r) => r.points));
  });
});
