/**
 * What a Cochon Tapé bot wants to do right now (the server adds a human-like delay).
 * Fair: it only looks at its own hand and public table info.
 */
import { CHASE_MAP, type ChaseState, type Vec } from './chase.js';
import { familyIn, passableCards, type CochonAction, type CochonState } from './engine.js';

export type CochonBotIntent =
  { kind: 'pass'; cardId: string } | { kind: 'hideWithFamily' } | { kind: 'hideInRace' } | null;

export function cochonBotIntent(state: CochonState, playerId: number): CochonBotIntent {
  const me = state.players.find((p) => p.id === playerId);
  if (!me) return null;
  if (state.phase === 'race') {
    const race = state.race!;
    return race.hides.some((h) => h.playerId === playerId) ? null : { kind: 'hideInRace' };
  }
  if (state.phase !== 'passing') return null;
  if (familyIn(me.hand)) return { kind: 'hideWithFamily' };
  if (state.players[state.turn]?.id !== playerId) return null;
  // Keep what you have most of: pass the Joker, or a card from your smallest group.
  const count = (rank: string) => me.hand.filter((c) => c.rank === rank).length;
  const options = passableCards(me).sort(
    (a, b) => (a.rank === 'JOKER' ? -1 : count(a.rank)) - (b.rank === 'JOKER' ? -1 : count(b.rank)),
  );
  return options[0] ? { kind: 'pass', cardId: options[0].id } : null;
}

/** Turn an intent into a rules action (bots hide "now", with no latency to adjust). */
export function cochonBotAction(
  intent: NonNullable<CochonBotIntent>,
  playerId: number,
  now: number,
): CochonAction {
  return intent.kind === 'pass'
    ? { type: 'pass', playerId, cardId: intent.cardId }
    : { type: 'hide', playerId, at: now, rtt: 0 };
}

/**
 * Chase steering: the runner heads for the safe hut, chasers head for the runner
 * (a bit lazily, so a human runner has a chance). A little sideways nudge gets them
 * round trees.
 */
export function chaseBotDirection(state: ChaseState, playerId: number, random: () => number): Vec {
  const me = state.pos[playerId];
  if (!me) return { x: 0, y: 0 };
  const isRunner = playerId === state.runnerId;
  const target = isRunner
    ? CHASE_MAP.huts[state.settings.targetHut]!
    : (state.pos[state.runnerId] ?? me);
  let x = target.x - me.x;
  let y = target.y - me.y;
  const len = Math.hypot(x, y);
  if (len < 0.5) return { x: 0, y: 0 };
  x /= len;
  y /= len;
  // Tree ahead? Step sideways.
  for (const t of CHASE_MAP.trees) {
    const ahead = { x: me.x + x * (t.r + 2), y: me.y + y * (t.r + 2) };
    if (Math.hypot(ahead.x - t.x, ahead.y - t.y) < t.r + 1.5) {
      [x, y] = [x - y * 0.9, y + x * 0.9];
      break;
    }
  }
  const jitter = (random() - 0.5) * 0.3;
  const speed = isRunner ? 1 : 0.75;
  const l2 = Math.hypot(x + jitter, y - jitter) || 1;
  return { x: ((x + jitter) / l2) * speed, y: ((y - jitter) / l2) * speed };
}
