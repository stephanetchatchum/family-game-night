/**
 * What a Cochon Tapé bot wants to do right now (the server adds a human-like delay).
 * Fair: it only looks at its own hand and public table info.
 */
import { CHASE, CHASE_MAP, type ChaseState, type Vec } from './chase.js';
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
 * Chase steering: the runner heads for the big tree, chasers head for the runner
 * (a bit lazily, so a human runner has a chance). A sideways step gets them round
 * huts and stalls.
 */
export function chaseBotDirection(state: ChaseState, playerId: number, random: () => number): Vec {
  const me = state.pos[playerId];
  if (!me) return { x: 0, y: 0 };
  const isRunner = playerId === state.runnerId;
  // Chasers aim a little behind the runner and wobble: they're cousins, not missiles.
  const runnerPos = state.pos[state.runnerId] ?? me;
  const wobble = Math.sin(Date.now() / 700 + playerId) * 3;
  const target = isRunner ? CHASE_MAP.goal : { x: runnerPos.x - 1.5, y: runnerPos.y + wobble };
  let x = target.x - me.x;
  let y = target.y - me.y;
  const len = Math.hypot(x, y);
  if (len < 0.5) return { x: 0, y: 0 };
  x /= len;
  y /= len;
  for (const o of CHASE_MAP.obstacles) {
    const ahead = { x: me.x + x * (o.r + 2), y: me.y + y * (o.r + 2) };
    if (Math.hypot(ahead.x - o.x, ahead.y - o.y) < o.r + 1.5) {
      // Step to whichever side of it is nearer the target.
      const side = (o.y - me.y) * x - (o.x - me.x) * y > 0 ? -1 : 1;
      [x, y] = [x - side * y * 0.9, y + side * x * 0.9];
      break;
    }
  }
  const jitter = (random() - 0.5) * 0.3;
  const speed = isRunner ? 1 : 0.85;
  const l2 = Math.hypot(x + jitter, y - jitter) || 1;
  return { x: ((x + jitter) / l2) * speed, y: ((y - jitter) / l2) * speed };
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
