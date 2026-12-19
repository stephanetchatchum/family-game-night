import { describe, expect, it } from 'vitest';
import { seededRandom } from '../check/cards.js';
import {
  CHASE,
  CHASE_MAP,
  animalAt,
  boost,
  chaseSnapshot,
  createChase,
  flap,
  setInput,
  stepChase,
  type ChaseEvent,
  type ChaseSettings,
  type ChaseState,
} from './chase.js';

const RUNNER = 1;
const [X, Y] = [2, 3];
const settings: ChaseSettings = { headStartMs: 3000, timeLimitMs: 30_000, autoFlap: false };
const rnd = () => seededRandom(7);

/** Run the chase in 50 ms steps until `until` (or it ends). */
function run(s: ChaseState, from: number, until: number) {
  const events: ChaseEvent[] = [];
  for (let t = from + 50; t <= until && !s.outcome; t += 50)
    events.push(...stepChase(s, 50, t, rnd()));
  return events;
}

/** A quiet spot in the road, away from stalls and animals' paths. */
const QUIET = { x: 16, y: 34 };

describe('the chase', () => {
  it('chasers wait during the head start; the runner moves', () => {
    const s = createChase(RUNNER, [X, Y], settings, 0);
    setInput(s, RUNNER, { x: 1, y: 0 });
    setInput(s, X, { x: 1, y: 0 });
    const chaserStart = { ...s.pos[X]! };
    run(s, 0, 1000);
    expect(s.pos[X]).toEqual(chaserStart);
    expect(s.pos[RUNNER]!.x).toBeGreaterThan(CHASE_MAP.start.x + 8);
  });

  it('touching the big tree = safe', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    const g = CHASE_MAP.goal;
    s.pos[RUNNER] = { x: g.x - 12, y: g.y };
    setInput(s, RUNNER, { x: 1, y: 0 });
    const events = run(s, 0, 3000);
    expect(events).toContainEqual({ type: 'safe' });
    expect(s.outcome).toBe('safe');
  });

  it('the time limit makes the runner safe automatically', () => {
    const s = createChase(RUNNER, [X], { ...settings, timeLimitMs: 2000 }, 0);
    expect(run(s, 0, 3000)).toContainEqual({ type: 'timeout' });
    expect(s.outcome).toBe('timeout');
  });

  it('FLAP: close = the runner slows; far = a miss; then the leaf needs a moment', () => {
    const s = createChase(RUNNER, [X], { ...settings, headStartMs: 0 }, 0);
    s.pos[RUNNER] = { ...QUIET };
    s.pos[X] = { x: QUIET.x - 8, y: QUIET.y };
    expect(flap(s, X, 100)).toEqual({ type: 'whiff', by: X });
    expect(flap(s, X, 200)).toBeNull(); // still swinging
    s.pos[X] = { x: QUIET.x - 2, y: QUIET.y };
    expect(flap(s, X, 100 + CHASE.flapCooldownMs)).toEqual({ type: 'bonk', by: X });
    expect(s.bonks).toBe(1);
    // Straight after a flap the runner can't be flapped again: time to escape.
    expect(flap(s, X, 100 + CHASE.flapCooldownMs * 2)).toEqual({ type: 'whiff', by: X });
    expect(s.bonks).toBe(1);
    // Slowed: covers less ground.
    setInput(s, RUNNER, { x: 0, y: -1 });
    const before = s.pos[RUNNER]!.y;
    const t = 100 + CHASE.flapCooldownMs + 100;
    stepChase(s, 100, t, rnd());
    expect(before - s.pos[RUNNER]!.y).toBeCloseTo(CHASE.slowedSpeed * 0.1, 5);
  });

  it('the runner cannot flap, and nobody flaps during the head start', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    expect(flap(s, RUNNER, 5000)).toBeNull();
    s.pos[X] = { x: s.pos[RUNNER]!.x - 1, y: s.pos[RUNNER]!.y };
    expect(flap(s, X, 100)).toBeNull();
  });

  it('auto-flap (host option) flaps by itself when close', () => {
    const s = createChase(RUNNER, [X], { ...settings, headStartMs: 0, autoFlap: true }, 0);
    s.pos[RUNNER] = { ...QUIET };
    s.pos[X] = { x: QUIET.x - 2, y: QUIET.y };
    expect(stepChase(s, 50, 50, rnd())).toContainEqual({ type: 'bonk', by: X });
  });

  it('BOOST: a short sprint, then a recharge', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    s.pos[RUNNER] = { ...QUIET };
    setInput(s, RUNNER, { x: 0, y: -1 });
    expect(boost(s, RUNNER, 0)).toEqual({ type: 'boost', playerId: RUNNER });
    const before = s.pos[RUNNER]!.y;
    stepChase(s, 100, 100, rnd());
    expect(before - s.pos[RUNNER]!.y).toBeCloseTo(
      CHASE.runnerSpeed * CHASE.runnerBoost.factor * 0.1,
      5,
    );
    expect(boost(s, RUNNER, 1000)).toBeNull(); // recharging
    expect(boost(s, RUNNER, CHASE.runnerBoost.cooldownMs)).not.toBeNull();
  });

  it('bumping into a chicken or goat makes you stumble (once, then a short break)', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    const chicken = animalAt(0, 50);
    s.pos[RUNNER] = { x: chicken.x, y: chicken.y };
    const events = stepChase(s, 50, 50, rnd());
    expect(events).toContainEqual({ type: 'stumble', playerId: RUNNER, animal: 'chicken' });
    expect(stepChase(s, 50, 100, rnd()).some((e) => e.type === 'stumble')).toBe(false);
  });

  it('everyone has the same speed limit, whatever they send', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    s.pos[RUNNER] = { ...QUIET };
    setInput(s, RUNNER, { x: 0, y: -50 }); // a cheeky client
    const before = s.pos[RUNNER]!.y;
    stepChase(s, 100, 100, rnd());
    expect(before - s.pos[RUNNER]!.y).toBeCloseTo(CHASE.runnerSpeed * 0.1, 5);
  });

  it('nobody walks off the map or through huts', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    setInput(s, RUNNER, { x: -1, y: 0 });
    run(s, 0, 4000);
    expect(s.pos[RUNNER]!.x).toBeGreaterThanOrEqual(CHASE.bodyRadius);
    const hut = CHASE_MAP.obstacles[0]!;
    s.pos[RUNNER] = { x: hut.x, y: hut.y + hut.r + 3 };
    setInput(s, RUNNER, { x: 0, y: -1 });
    run(s, 4000, 4400);
    const d = Math.hypot(s.pos[RUNNER]!.x - hut.x, s.pos[RUNNER]!.y - hut.y);
    expect(d).toBeGreaterThanOrEqual(hut.r + CHASE.bodyRadius - 0.01);
  });

  it('snapshots carry headings, boosts and recharge times', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    setInput(s, RUNNER, { x: 0, y: 1 });
    boost(s, RUNNER, 0);
    stepChase(s, 50, 50, rnd());
    const snap = chaseSnapshot(s, 50);
    expect(snap.pos.find((p) => p[0] === RUNNER)![3]).toBeCloseTo(Math.PI / 2, 1);
    expect(snap.boosting).toContain(RUNNER);
    expect(snap.ready.find((r) => r[0] === RUNNER)![1]).toBe(CHASE.runnerBoost.cooldownMs);
  });
});
