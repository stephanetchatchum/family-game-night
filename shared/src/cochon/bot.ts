/**
 * What a Cochon Tapé bot wants to do right now (the server adds a human-like delay).
 * Fair: it only looks at its own hand and public table info.
 */
import { CHASE, CHASE_MAP, type ChaseState, type Vec } from './chase.js';
import { nextWaypoint } from './chaseMap.js';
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
 * Chase steering through the alleys: the runner follows the route to the big tree,
 * chasers follow the route to the runner (straight at them once the way is clear).
 * Chasers wobble a little: they're cousins, not missiles.
 */
export function chaseBotDirection(state: ChaseState, playerId: number, random: () => number): Vec {
  const me = state.pos[playerId];
  if (!me) return { x: 0, y: 0 };
  const isRunner = playerId === state.runnerId;
  const target = isRunner ? CHASE_MAP.goal : (state.pos[state.runnerId] ?? me);
  const next = nextWaypoint(me, target, CHASE.bodyRadius);
  let x = next.x - me.x;
  let y = next.y - me.y;
  const len = Math.hypot(x, y);
  if (len < 0.5) return { x: 0, y: 0 };
  x /= len;
  y /= len;
  const jitter = (random() - 0.5) * (isRunner ? 0.15 : 0.35);
  const speed = isRunner ? 1 : 0.92;
  const l2 = Math.hypot(x - y * jitter, y + x * jitter) || 1;
  return { x: ((x - y * jitter) / l2) * speed, y: ((y + x * jitter) / l2) * speed };
}

/** Buttons a chase bot presses this step: boost when it matters, flap when close. */
export function chaseBotButtons(
  state: ChaseState,
  playerId: number,
  random: () => number,
): { boost: boolean; flap: boolean } {
  const me = state.pos[playerId];
  const runner = state.pos[state.runnerId];
  if (!me || !runner) return { boost: false, flap: false };
  if (playerId === state.runnerId) {
    const nearest = Math.min(
      ...state.chaserIds.map((id) => Math.hypot(state.pos[id]!.x - me.x, state.pos[id]!.y - me.y)),
    );
    return { boost: nearest < 7 && random() < 0.3, flap: false };
  }
  const d = Math.hypot(runner.x - me.x, runner.y - me.y);
  return {
    boost: d > 6 && d < 16 && random() < 0.02,
    flap: !state.settings.autoFlap && d < CHASE.flapRange && random() < 0.08,
  };
}
