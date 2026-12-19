/**
 * Leaderboard points and fun titles.
 *
 * The aim is bonding, not competition: everyone who plays a game to the end gets
 * participation points, so quiet or newer cousins still climb the board. Winning
 * adds a bit more on top.
 */

/** Why points were given. Stored with every award, so titles can be worked out later. */
export type PointsReason =
  | 'played' // took part until the end
  | 'win' // won the game / round
  | 'place' // finished 2nd or 3rd
  | 'champion' // won an elimination tournament
  | 'wolf_win' // Werewolf: won as a werewolf (later)
  | 'last_hider' // Hide and Seek: last one found (later)
  | 'brave_cochon' // Cochon Tapé: completed CO-CHON-TA-PÉ (a friendly title, not a mock)
  | 'chase_safe' // Cochon Tapé chase: the runner reached the big tree
  | 'chase_flap'; // Cochon Tapé chase: a chaser landed a flap (up to 3)

export interface PointsAward {
  userId: number;
  points: number;
  reason: PointsReason;
}

export const POINTS = {
  played: 3,
  win: 10,
  second: 6,
  third: 4,
  championBonus: 8,
  /** Cochon Tapé: a little something for being a good sport. */
  braveCochon: 1,
  /** Chase: the runner touches the big tree. */
  chaseSafe: 3,
  /** Chase: per flap landed, at most chaseFlapMax. */
  chaseFlap: 1,
  chaseFlapMax: 3,
} as const;

/**
 * Check Game points for one finished round.
 * @param finishOrder user ids in the order they emptied their hands (winner first);
 *   the cousin left holding cards is last.
 * @param elimination true for the final round of an elimination tournament, where the
 *   winner is the champion and gets a bonus.
 */
export function checkGamePoints(finishOrder: number[], elimination = false): PointsAward[] {
  const awards: PointsAward[] = finishOrder.map((userId) => ({
    userId,
    points: POINTS.played,
    reason: 'played',
  }));
  const [first, second, third] = finishOrder;
  if (first !== undefined) awards.push({ userId: first, points: POINTS.win, reason: 'win' });
  // Places only make sense with enough players: in a 2-player game, 2nd is simply last.
  if (second !== undefined && finishOrder.length >= 3) {
    awards.push({ userId: second, points: POINTS.second, reason: 'place' });
  }
  if (third !== undefined && finishOrder.length >= 4) {
    awards.push({ userId: third, points: POINTS.third, reason: 'place' });
  }
  if (elimination && first !== undefined) {
    awards.push({ userId: first, points: POINTS.championBonus, reason: 'champion' });
  }
  return awards;
}

/**
 * Cochon Tapé points. Everyone gets participation points; fewer syllables = better
 * place (ties share the place). The Cochon Tapé gets a "Bravest Cochon" point too.
 */
export function cochonGamePoints(
  standings: { playerId: number; place: number }[],
  cochonTapeId: number | null,
): PointsAward[] {
  const awards: PointsAward[] = standings.map((s) => ({
    userId: s.playerId,
    points: POINTS.played,
    reason: 'played',
  }));
  const placed = standings.length;
  for (const s of standings) {
    if (s.playerId === cochonTapeId) continue;
    if (s.place === 1) awards.push({ userId: s.playerId, points: POINTS.win, reason: 'win' });
    else if (s.place === 2 && placed >= 3)
      awards.push({ userId: s.playerId, points: POINTS.second, reason: 'place' });
    else if (s.place === 3 && placed >= 4)
      awards.push({ userId: s.playerId, points: POINTS.third, reason: 'place' });
  }
  if (cochonTapeId !== null) {
    awards.push({ userId: cochonTapeId, points: POINTS.braveCochon, reason: 'brave_cochon' });
  }
  return awards;
}

/** Chase points: +3 for the runner reaching the tree, +1 per flap for chasers (max 3). */
export function chasePoints(
  runnerId: number,
  reachedTree: boolean,
  flapsBy: Record<number, number>,
): PointsAward[] {
  const awards: PointsAward[] = [];
  if (reachedTree)
    awards.push({ userId: runnerId, points: POINTS.chaseSafe, reason: 'chase_safe' });
  for (const [id, n] of Object.entries(flapsBy)) {
    const pts = Math.min(n, POINTS.chaseFlapMax) * POINTS.chaseFlap;
    if (pts > 0) awards.push({ userId: Number(id), points: pts, reason: 'chase_flap' });
  }
  return awards;
}

/** Add up awards per player: { userId: total }. */
export function totalsByPlayer(awards: PointsAward[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const a of awards) out[a.userId] = (out[a.userId] ?? 0) + a.points;
  return out;
}

export interface TitleDefinition {
  id: string;
  label: string;
  icon: string;
  /** Plain explanation shown in the guide and on hover. */
  description: string;
  game: string | null; // null = any game
  reason: PointsReason;
}

/** Each month, the cousin with the most of `reason` (in `game`) earns the title. */
export const TITLES: readonly TitleDefinition[] = [
  {
    id: 'check-champion',
    label: 'Check Champion',
    icon: '🃏',
    description: 'Most Check Game wins this month',
    game: 'check',
    reason: 'win',
  },
  {
    id: 'best-liar',
    label: 'Best Liar',
    icon: '🐺',
    description: 'Most Werewolf wins as a werewolf this month',
    game: 'werewolf',
    reason: 'wolf_win',
  },
  {
    id: 'master-hider',
    label: 'Master Hider',
    icon: '🙈',
    description: 'Most times the last one found in Hide and Seek this month',
    game: 'hide',
    reason: 'last_hider',
  },
  {
    id: 'bravest-cochon',
    label: 'Bravest Cochon',
    icon: '🐷',
    description: 'Ran the Cochon Tapé chase the most times this month',
    game: 'cochon',
    reason: 'brave_cochon',
  },
  {
    id: 'always-at-the-fire',
    label: 'Always at the Fire',
    icon: '🔥',
    description: 'Played the most games this month',
    game: null,
    reason: 'played',
  },
];

/** Monthly season key, e.g. "2026-11". Uses UTC so every country agrees. */
export function seasonOf(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** "2026-11" -> "November 2026". */
export function seasonLabel(season: string): string {
  const [year, month] = season.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, 1)).toLocaleDateString('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** A game night: points from the last this-many hours count as "tonight". */
export const TONIGHT_HOURS = 12;

export type LeaderboardScope = 'tonight' | 'month' | 'all';

/** GET /api/leaderboard?scope=tonight|month|all */
export interface LeaderboardRow {
  rank: number;
  userId: number;
  nickname: string;
  appearance: import('./character.js').CharacterAppearance;
  points: number;
  gamesPlayed: number;
  /** Title ids (see TITLES) this cousin holds this month. */
  titles: string[];
}

export interface LeaderboardResponse {
  scope: LeaderboardScope;
  /** A game id for that game's board, or null for all games together. */
  game: string | null;
  season: string;
  rows: LeaderboardRow[];
}
