/**
 * Leaderboard: saving points after a game, and reading the monthly and all-time boards.
 */
import {
  TITLES,
  TONIGHT_HOURS,
  type LeaderboardScope,
  isBotId,
  sanitizeAppearance,
  seasonOf,
  type LeaderboardResponse,
  type LeaderboardRow,
  type PointsAward,
} from '@fgn/shared';
import type { Db, Queryable } from '../db/db.js';

/** Save all awards from one finished game, all-or-nothing. */
export async function recordAwards(
  db: Db,
  gameId: string,
  awards: PointsAward[],
  options: { matchId?: string; now?: Date } = {},
): Promise<void> {
  const season = seasonOf(options.now ?? new Date());
  await db.transaction(async (tx) => {
    // Test bots (negative ids) play for fun only: no points.
    for (const award of awards.filter((a) => !isBotId(a.userId))) {
      await tx.query(
        `INSERT INTO points (user_id, game_id, reason, points, season, match_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [award.userId, gameId, award.reason, award.points, season, options.matchId ?? null],
      );
    }
  });
}

/**
 * Admin tool: start the monthly board from zero. Points are kept (marked cleared),
 * so the all-time board doesn't change and nothing is lost.
 */
export async function resetMonth(db: Queryable, now = new Date()): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `WITH cleared AS (
       UPDATE points SET cleared_at = now()
       WHERE season = $1 AND cleared_at IS NULL
       RETURNING 1
     ) SELECT count(*)::int AS n FROM cleared`,
    [seasonOf(now)],
  );
  return rows[0]?.n ?? 0;
}

interface TotalRow {
  user_id: number;
  nickname: string;
  appearance: unknown;
  total: number;
  games: number;
}

export async function getLeaderboard(
  db: Queryable,
  scope: LeaderboardScope,
  now = new Date(),
  game: string | null = null,
): Promise<LeaderboardResponse> {
  const season = seasonOf(now);
  // Month: this season, minus anything an admin cleared. All time: everything ever.
  // A game id narrows it to that game's points.
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (scope === 'month') {
    params.push(season);
    conditions.push(`p.season = $${params.length} AND p.cleared_at IS NULL`);
  }
  if (scope === 'tonight') {
    params.push(new Date(now.getTime() - TONIGHT_HOURS * 3600_000).toISOString());
    conditions.push(`p.created_at >= $${params.length}`);
  }
  if (game) {
    params.push(game);
    conditions.push(`p.game_id = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await db.query<TotalRow>(
    `SELECT u.id AS user_id, u.nickname, u.appearance,
            sum(p.points)::int AS total,
            count(*) FILTER (WHERE p.reason = 'played')::int AS games
     FROM points p JOIN users u ON u.id = p.user_id
     ${where}
     GROUP BY u.id
     ORDER BY total DESC, games DESC, u.nickname ASC`,
    params,
  );

  const titles = await monthlyTitles(db, season);

  // Equal points share a rank (1, 2, 2, 4…).
  const result: LeaderboardRow[] = [];
  rows.forEach((row, index) => {
    const previous = result[index - 1];
    const rank = previous && previous.points === row.total ? previous.rank : index + 1;
    result.push({
      rank,
      userId: row.user_id,
      nickname: row.nickname,
      appearance: sanitizeAppearance(row.appearance),
      points: row.total,
      gamesPlayed: row.games,
      titles: titles.get(row.user_id) ?? [],
    });
  });
  return { scope, game, season, rows: result };
}

/** Who holds each title this month (ties: everyone tied gets it). */
async function monthlyTitles(db: Queryable, season: string): Promise<Map<number, string[]>> {
  const holders = new Map<number, string[]>();
  for (const title of TITLES) {
    const { rows } = await db.query<{ user_id: number; n: number }>(
      `SELECT user_id, count(*)::int AS n FROM points
       WHERE season = $1 AND cleared_at IS NULL AND reason = $2
         AND ($3::text IS NULL OR game_id = $3)
       GROUP BY user_id ORDER BY n DESC`,
      [season, title.reason, title.game],
    );
    const best = rows[0]?.n ?? 0;
    if (best === 0) continue;
    for (const row of rows.filter((r) => r.n === best)) {
      holders.set(row.user_id, [...(holders.get(row.user_id) ?? []), title.id]);
    }
  }
  return holders;
}
