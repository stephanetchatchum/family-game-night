/**
 * The Cochon Tapé chase: pure logic, no drawing.
 *
 * The Cochon Tapé runs for the target hut; everyone else chases and can only "bonk"
 * them with something soft, which slows them down for a moment. Touching the hut =
 * safe. A time limit makes the runner safe automatically.
 *
 * Positions are in map units (the map is MAP.width × MAP.height). The server steps
 * this ~15 times a second from each player's joystick direction, so everyone moves at
 * the same speed whatever their device. The renderer (2D today, the 3D village later)
 * only reads positions and events.
 */

export interface Vec {
  x: number;
  y: number;
}

/** Placeholder village: a start in the middle-left, huts around the edges, some trees. */
export const CHASE_MAP = {
  width: 100,
  height: 60,
  start: { x: 18, y: 30 },
  /** The chasers wait here during the head start. */
  chaserStart: { x: 8, y: 30 },
  huts: [
    { x: 88, y: 10 },
    { x: 90, y: 48 },
    { x: 55, y: 6 },
    { x: 60, y: 54 },
    { x: 75, y: 30 },
  ] as Vec[],
  /** Round obstacles (trees, the well). Nobody can walk through them. */
  trees: [
    { x: 40, y: 22, r: 4 },
    { x: 42, y: 42, r: 3.5 },
    { x: 66, y: 18, r: 3 },
    { x: 70, y: 42, r: 3.5 },
  ],
} as const;

export const CHASE = {
  runnerSpeed: 16, // units per second
  chaserSpeed: 17.5, // slightly faster
  slowedSpeed: 7,
  slowMs: 700,
  bonkRange: 3.5,
  bonkCooldownMs: 1200,
  hutRange: 4.5,
  bodyRadius: 1.5,
} as const;

/** Soft, silly things chasers bonk with (picked at random, purely for the animation). */
export const BONK_ITEMS = [
  '🪶 pillow',
  '🍌 banana leaf',
  '🐔 rubber chicken',
  '🧦 sock',
  '🎈 balloon',
] as const;

export interface ChaseSettings {
  headStartMs: number;
  timeLimitMs: number;
  /** Index into CHASE_MAP.huts. */
  targetHut: number;
}

export type ChaseOutcome = 'safe' | 'timeout';

export interface ChaseState {
  settings: ChaseSettings;
  runnerId: number;
  chaserIds: number[];
  pos: Record<number, Vec>;
  /** Each player's current joystick direction (length ≤ 1). */
  input: Record<number, Vec>;
  startedAt: number;
  runnerSlowUntil: number;
  /** Per chaser: when they can bonk again. */
  bonkReadyAt: Record<number, number>;
  bonks: number;
  outcome: ChaseOutcome | null;
  endedAt: number | null;
}

export type ChaseEvent =
  { type: 'bonk'; by: number; item: number } | { type: 'safe' } | { type: 'timeout' };

export function createChase(
  runnerId: number,
  chaserIds: number[],
  settings: ChaseSettings,
  now: number,
): ChaseState {
  const pos: Record<number, Vec> = { [runnerId]: { ...CHASE_MAP.start } };
  chaserIds.forEach((id, i) => {
    // Chasers line up behind the start, a little apart.
    const spread = (i - (chaserIds.length - 1) / 2) * 4;
    pos[id] = { x: CHASE_MAP.chaserStart.x, y: CHASE_MAP.chaserStart.y + spread };
  });
  return {
    settings: {
      ...settings,
      targetHut: Math.min(Math.max(0, settings.targetHut), CHASE_MAP.huts.length - 1),
    },
    runnerId,
    chaserIds,
    pos,
    input: {},
    startedAt: now,
    runnerSlowUntil: 0,
    bonkReadyAt: {},
    bonks: 0,
    outcome: null,
    endedAt: null,
  };
}

/** Set a player's joystick direction. Anything longer than 1 is shortened. */
export function setInput(state: ChaseState, playerId: number, dir: Vec) {
  if (!(playerId in state.pos)) return;
  const x = Number.isFinite(dir.x) ? dir.x : 0;
  const y = Number.isFinite(dir.y) ? dir.y : 0;
  const len = Math.hypot(x, y);
  state.input[playerId] = len > 1 ? { x: x / len, y: y / len } : { x, y };
}

const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

export const chasersMayMove = (state: ChaseState, now: number) =>
  now >= state.startedAt + state.settings.headStartMs;

/** Keep a point inside the map and outside the trees. */
function collide(p: Vec): Vec {
  const r = CHASE.bodyRadius;
  let x = Math.min(CHASE_MAP.width - r, Math.max(r, p.x));
  let y = Math.min(CHASE_MAP.height - r, Math.max(r, p.y));
  for (const t of CHASE_MAP.trees) {
    const d = Math.hypot(x - t.x, y - t.y);
    const min = t.r + r;
    if (d < min && d > 0) {
      x = t.x + ((x - t.x) / d) * min;
      y = t.y + ((y - t.y) / d) * min;
    }
  }
  return { x, y };
}

/** Advance the chase by dtMs. Returns what happened (bonks, the end). */
export function stepChase(
  state: ChaseState,
  dtMs: number,
  now: number,
  random: () => number,
): ChaseEvent[] {
  if (state.outcome) return [];
  const events: ChaseEvent[] = [];
  const dt = Math.min(dtMs, 250) / 1000; // a stalled server doesn't teleport people

  const move = (id: number, speed: number) => {
    const dir = state.input[id] ?? { x: 0, y: 0 };
    const p = state.pos[id]!;
    state.pos[id] = collide({ x: p.x + dir.x * speed * dt, y: p.y + dir.y * speed * dt });
  };

  move(state.runnerId, now < state.runnerSlowUntil ? CHASE.slowedSpeed : CHASE.runnerSpeed);
  if (chasersMayMove(state, now)) {
    for (const id of state.chaserIds) move(id, CHASE.chaserSpeed);
  }

  const runner = state.pos[state.runnerId]!;
  if (dist(runner, CHASE_MAP.huts[state.settings.targetHut]!) <= CHASE.hutRange) {
    return [...events, ...finish(state, 'safe', now)];
  }

  if (chasersMayMove(state, now)) {
    for (const id of state.chaserIds) {
      if (now < (state.bonkReadyAt[id] ?? 0)) continue;
      if (dist(state.pos[id]!, runner) <= CHASE.bonkRange) {
        state.bonkReadyAt[id] = now + CHASE.bonkCooldownMs;
        state.runnerSlowUntil = now + CHASE.slowMs;
        state.bonks += 1;
        events.push({ type: 'bonk', by: id, item: Math.floor(random() * BONK_ITEMS.length) });
      }
    }
  }

  if (now >= state.startedAt + state.settings.timeLimitMs) {
    events.push(...finish(state, 'timeout', now));
  }
  return events;
}

function finish(state: ChaseState, outcome: ChaseOutcome, now: number): ChaseEvent[] {
  state.outcome = outcome;
  state.endedAt = now;
  return [{ type: outcome }];
}

/** Everything a screen needs to draw one frame (nothing here is secret). */
export interface ChaseSnapshot {
  t: number;
  runnerId: number;
  /** [playerId, x, y] rounded to 0.1 to keep messages small. */
  pos: [number, number, number][];
  slowed: boolean;
  chasersMove: boolean;
  targetHut: number;
  endsAt: number;
  bonks: number;
  outcome: ChaseOutcome | null;
}

export function chaseSnapshot(state: ChaseState, now: number): ChaseSnapshot {
  return {
    t: now,
    runnerId: state.runnerId,
    pos: Object.entries(state.pos).map(([id, p]) => [
      Number(id),
      Math.round(p.x * 10) / 10,
      Math.round(p.y * 10) / 10,
    ]),
    slowed: now < state.runnerSlowUntil,
    chasersMove: chasersMayMove(state, now),
    targetHut: state.settings.targetHut,
    endsAt: state.startedAt + state.settings.timeLimitMs,
    bonks: state.bonks,
    outcome: state.outcome,
  };
}
