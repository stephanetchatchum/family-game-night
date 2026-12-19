/**
 * The Cochon Tapé chase: pure logic, no drawing.
 *
 * The Cochon Tapé runs down the village road to the big tree at the end; everyone else
 * chases them with a floppy banana-leaf "whip". A flap never hurts: it makes the runner
 * wobble and slows them for a moment. Touching the tree = safe. A time limit makes the
 * runner safe automatically.
 *
 *  - Boost: everyone has a short sprint that then recharges (the runner's is stronger).
 *  - Flap: chasers press FLAP when they're close (or the host turns on auto-flap).
 *    Swinging too far away is a comic miss, and the leaf needs a moment to swing again.
 *  - Chickens and goats wander across the road; bump into one and you stumble.
 *
 * Positions are in map units: x runs along the road (0 → CHASE_MAP.length), y across it.
 * The server steps this ~15 times a second from each player's joystick, so everyone
 * moves at the same speed whatever their device. Screens (the 3D village, or the flat
 * 2D map in low data mode) only read snapshots and events.
 */

export interface Vec {
  x: number;
  y: number;
}

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export const CHASE_MAP = {
  length: 130,
  width: 44,
  start: { x: 12, y: 22 },
  /** The chasers wait here during the head start. */
  chaserStart: { x: 3, y: 22 },
  /** The big tree at the end of the village: touch it to be safe. */
  goal: { x: 122, y: 22, r: 3.5 },
  /** Things nobody can walk through: huts, market stalls, trees, the well. */
  obstacles: [
    // huts along both sides of the road
    { x: 22, y: 6, r: 4.5, kind: 'hut' },
    { x: 26, y: 38, r: 4.5, kind: 'hut' },
    { x: 48, y: 5, r: 4.5, kind: 'hut' },
    { x: 54, y: 39, r: 4.5, kind: 'hut' },
    { x: 80, y: 6, r: 4.5, kind: 'hut' },
    { x: 86, y: 38, r: 4.5, kind: 'hut' },
    { x: 104, y: 7, r: 4.5, kind: 'hut' },
    { x: 108, y: 37, r: 4.5, kind: 'hut' },
    // market stalls and the well, in the road: dodge round them
    { x: 36, y: 17, r: 2.6, kind: 'stall' },
    { x: 42, y: 29, r: 2.6, kind: 'stall' },
    { x: 64, y: 22, r: 3, kind: 'well' },
    { x: 74, y: 13, r: 2.6, kind: 'stall' },
    { x: 76, y: 31, r: 2.6, kind: 'stall' },
    { x: 96, y: 21, r: 2.6, kind: 'stall' },
    // trees
    { x: 32, y: 2, r: 3, kind: 'tree' },
    { x: 66, y: 42, r: 3, kind: 'tree' },
    { x: 92, y: 3, r: 3, kind: 'tree' },
    { x: 116, y: 41, r: 3, kind: 'tree' },
  ] as (Circle & { kind: 'hut' | 'stall' | 'well' | 'tree' })[],
  /** Wandering animals: each walks a lazy loop around its centre. */
  animals: [
    { kind: 'chicken', x: 30, y: 24, rx: 4, ry: 7, speed: 0.9, phase: 0 },
    { kind: 'goat', x: 58, y: 14, rx: 3, ry: 6, speed: 0.5, phase: 1.5 },
    { kind: 'chicken', x: 70, y: 28, rx: 5, ry: 5, speed: 1.1, phase: 3 },
    { kind: 'goat', x: 90, y: 28, rx: 4, ry: 7, speed: 0.6, phase: 4.2 },
    { kind: 'chicken', x: 112, y: 16, rx: 3, ry: 6, speed: 1, phase: 2 },
  ] as const,
} as const;

export const CHASE = {
  runnerSpeed: 15, // units per second
  // A touch slower than the runner: chasers catch up with their boost, or when the
  // runner bumps into things. Otherwise a good runner can stay ahead.
  chaserSpeed: 14.6,
  slowedSpeed: 8.5,
  bodyRadius: 1.2,
  animalRadius: 1.1,
  flapRange: 4.2,
  flapCooldownMs: 1200,
  flapSlowMs: 500,
  /** After a flap the runner can't be flapped again for a moment: time to escape. */
  flapImmuneMs: 1500,
  /** Swinging the leaf costs the chaser a moment too. */
  flapRecoverMs: 750,
  stumbleMs: 600,
  /** An animal can't trip the same player again straight away. */
  stumbleImmuneMs: 1500,
  runnerBoost: { factor: 1.8, ms: 1100, cooldownMs: 5000 },
  chaserBoost: { factor: 1.6, ms: 900, cooldownMs: 6000 },
} as const;

/** Where animal `i` is, `ms` after the chase started (the same on server and screens). */
export function animalAt(i: number, ms: number): Vec & { heading: number } {
  const a = CHASE_MAP.animals[i]!;
  const t = (ms / 1000) * a.speed + a.phase;
  const x = a.x + Math.sin(t) * a.rx;
  const y = a.y + Math.sin(t * 2) * a.ry * 0.5 + Math.cos(t) * a.ry * 0.5;
  // Facing: the direction it's moving.
  const dx = Math.cos(t) * a.rx;
  const dy = Math.cos(t * 2) * a.ry - Math.sin(t) * a.ry * 0.5;
  return { x, y, heading: Math.atan2(dy, dx) };
}

export interface ChaseSettings {
  headStartMs: number;
  timeLimitMs: number;
  /** Chasers flap automatically when close (otherwise they press FLAP). */
  autoFlap: boolean;
}

export type ChaseOutcome = 'safe' | 'timeout';

export interface ChaseState {
  settings: ChaseSettings;
  runnerId: number;
  chaserIds: number[];
  pos: Record<number, Vec>;
  /** Which way each player faces (radians, 0 = down the road). */
  heading: Record<number, number>;
  /** Each player's current joystick direction (length ≤ 1). */
  input: Record<number, Vec>;
  startedAt: number;
  /** Per player: slowed (flapped or stumbled) until this time. */
  slowUntil: Record<number, number>;
  boostUntil: Record<number, number>;
  boostReadyAt: Record<number, number>;
  flapReadyAt: Record<number, number>;
  /** Per player per animal: can't be tripped by it again until this time. */
  immuneUntil: Record<string, number>;
  /** The runner can't be flapped again until this time. */
  runnerSafeUntil?: number;
  /** Hits on the runner. */
  bonks: number;
  outcome: ChaseOutcome | null;
  endedAt: number | null;
}

export type ChaseEvent =
  | { type: 'bonk'; by: number }
  | { type: 'whiff'; by: number }
  | { type: 'boost'; playerId: number }
  | { type: 'stumble'; playerId: number; animal: 'chicken' | 'goat' }
  | { type: 'safe' }
  | { type: 'timeout' };

export function createChase(
  runnerId: number,
  chaserIds: number[],
  settings: ChaseSettings,
  now: number,
): ChaseState {
  const pos: Record<number, Vec> = { [runnerId]: { ...CHASE_MAP.start } };
  const heading: Record<number, number> = { [runnerId]: 0 };
  chaserIds.forEach((id, i) => {
    // Chasers line up behind the start, a little apart.
    const spread = (i - (chaserIds.length - 1) / 2) * 3;
    pos[id] = { x: CHASE_MAP.chaserStart.x, y: CHASE_MAP.chaserStart.y + spread };
    heading[id] = 0;
  });
  return {
    settings,
    runnerId,
    chaserIds,
    pos,
    heading,
    input: {},
    startedAt: now,
    slowUntil: {},
    boostUntil: {},
    boostReadyAt: {},
    flapReadyAt: {},
    immuneUntil: {},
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

const mayMove = (state: ChaseState, id: number, now: number) =>
  id === state.runnerId || chasersMayMove(state, now);

/** BOOST: a short sprint, then a recharge. Returns the event, or null if not ready. */
export function boost(state: ChaseState, playerId: number, now: number): ChaseEvent | null {
  if (state.outcome || !(playerId in state.pos) || !mayMove(state, playerId, now)) return null;
  if (now < (state.boostReadyAt[playerId] ?? 0)) return null;
  const b = playerId === state.runnerId ? CHASE.runnerBoost : CHASE.chaserBoost;
  state.boostUntil[playerId] = now + b.ms;
  state.boostReadyAt[playerId] = now + b.cooldownMs;
  return { type: 'boost', playerId };
}

/** FLAP: a chaser swings the banana leaf. Close enough = the runner wobbles and slows. */
export function flap(state: ChaseState, chaserId: number, now: number): ChaseEvent | null {
  if (state.outcome || !state.chaserIds.includes(chaserId) || !chasersMayMove(state, now)) {
    return null;
  }
  if (now < (state.flapReadyAt[chaserId] ?? 0)) return null;
  state.flapReadyAt[chaserId] = now + CHASE.flapCooldownMs;
  state.slowUntil[chaserId] = Math.max(state.slowUntil[chaserId] ?? 0, now + CHASE.flapRecoverMs);
  const immune = now < (state.runnerSafeUntil ?? 0);
  if (immune || dist(state.pos[chaserId]!, state.pos[state.runnerId]!) > CHASE.flapRange) {
    return { type: 'whiff', by: chaserId };
  }
  state.slowUntil[state.runnerId] = now + CHASE.flapSlowMs;
  state.runnerSafeUntil = now + CHASE.flapImmuneMs;
  state.bonks += 1;
  return { type: 'bonk', by: chaserId };
}

/**
 * Move a body one step: the same function the server uses, so screens can move your
 * own character instantly (and it matches what the server will say).
 */
export function stepBody(p: Vec, dir: Vec, speed: number, dt: number): Vec {
  return collide({ x: p.x + dir.x * speed * dt, y: p.y + dir.y * speed * dt });
}

/** Keep a point on the map and out of huts, stalls and trees. */
function collide(p: Vec): Vec {
  const r = CHASE.bodyRadius;
  let x = Math.min(CHASE_MAP.length - r, Math.max(r, p.x));
  let y = Math.min(CHASE_MAP.width - r, Math.max(r, p.y));
  for (const o of CHASE_MAP.obstacles) {
    const d = Math.hypot(x - o.x, y - o.y);
    const min = o.r + r;
    if (d < min && d > 0) {
      x = o.x + ((x - o.x) / d) * min;
      y = o.y + ((y - o.y) / d) * min;
    }
  }
  return { x, y };
}

/** Advance the chase by dtMs. Returns what happened (flaps, stumbles, the end). */
export function stepChase(
  state: ChaseState,
  dtMs: number,
  now: number,
  random: () => number,
): ChaseEvent[] {
  void random;
  if (state.outcome) return [];
  const events: ChaseEvent[] = [];
  const dt = Math.min(dtMs, 250) / 1000; // a stalled server doesn't teleport people
  const sinceStart = now - state.startedAt;
  const animals = CHASE_MAP.animals.map((_, i) => animalAt(i, sinceStart));

  for (const id of [state.runnerId, ...state.chaserIds]) {
    if (!mayMove(state, id, now)) continue;
    const isRunner = id === state.runnerId;
    let speed: number = isRunner ? CHASE.runnerSpeed : CHASE.chaserSpeed;
    if (now < (state.boostUntil[id] ?? 0)) {
      speed *= isRunner ? CHASE.runnerBoost.factor : CHASE.chaserBoost.factor;
    }
    if (now < (state.slowUntil[id] ?? 0)) speed = Math.min(speed, CHASE.slowedSpeed);
    const dir = state.input[id] ?? { x: 0, y: 0 };
    const p = state.pos[id]!;
    state.pos[id] = stepBody(p, dir, speed, dt);
    if (Math.hypot(dir.x, dir.y) > 0.1) state.heading[id] = Math.atan2(dir.y, dir.x);

    // Bumped into a chicken or a goat?
    animals.forEach((a, i) => {
      const key = `${id}:${i}`;
      if (now < (state.immuneUntil[key] ?? 0)) return;
      if (dist(state.pos[id]!, a) <= CHASE.bodyRadius + CHASE.animalRadius) {
        state.immuneUntil[key] = now + CHASE.stumbleImmuneMs;
        state.slowUntil[id] = Math.max(state.slowUntil[id] ?? 0, now + CHASE.stumbleMs);
        events.push({ type: 'stumble', playerId: id, animal: CHASE_MAP.animals[i]!.kind });
      }
    });
  }

  // Chasers can't stand inside the runner: they're pushed back out (no "super glue").
  const runner = state.pos[state.runnerId]!;
  for (const id of state.chaserIds) {
    const c = state.pos[id]!;
    const d = dist(c, runner);
    const min = CHASE.bodyRadius * 2;
    if (d < min && d > 0) {
      state.pos[id] = collide({
        x: runner.x + ((c.x - runner.x) / d) * min,
        y: runner.y + ((c.y - runner.y) / d) * min,
      });
    }
  }
  const g = CHASE_MAP.goal;
  if (dist(runner, g) <= g.r + CHASE.bodyRadius + 0.6) {
    return [...events, ...finish(state, 'safe', now)];
  }

  if (state.settings.autoFlap && chasersMayMove(state, now)) {
    for (const id of state.chaserIds) {
      if (now < (state.flapReadyAt[id] ?? 0) || now < (state.runnerSafeUntil ?? 0)) continue;
      if (dist(state.pos[id]!, runner) <= CHASE.flapRange) {
        const e = flap(state, id, now);
        if (e) events.push(e);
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
  startedAt: number;
  runnerId: number;
  /** [playerId, x, y, heading] rounded to keep messages small. */
  pos: [number, number, number, number][];
  /** Players sprinting right now. */
  boosting: number[];
  /** Players slowed right now (flapped or stumbled). */
  slowed: number[];
  /** [playerId, boostReadyAt, flapReadyAt] so buttons can show their recharge. */
  ready: [number, number, number][];
  chasersMove: boolean;
  /** When the chasers are let go (end of the head start). */
  releaseAt: number;
  autoFlap: boolean;
  endsAt: number;
  bonks: number;
  outcome: ChaseOutcome | null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function chaseSnapshot(state: ChaseState, now: number): ChaseSnapshot {
  const ids = Object.keys(state.pos).map(Number);
  return {
    t: now,
    startedAt: state.startedAt,
    runnerId: state.runnerId,
    pos: ids.map((id) => [
      id,
      r1(state.pos[id]!.x),
      r1(state.pos[id]!.y),
      Math.round((state.heading[id] ?? 0) * 100) / 100,
    ]),
    boosting: ids.filter((id) => now < (state.boostUntil[id] ?? 0)),
    slowed: ids.filter((id) => now < (state.slowUntil[id] ?? 0)),
    ready: ids.map((id) => [id, state.boostReadyAt[id] ?? 0, state.flapReadyAt[id] ?? 0]),
    chasersMove: chasersMayMove(state, now),
    releaseAt: state.startedAt + state.settings.headStartMs,
    autoFlap: state.settings.autoFlap,
    endsAt: state.startedAt + state.settings.timeLimitMs,
    bonks: state.bonks,
    outcome: state.outcome,
  };
}
