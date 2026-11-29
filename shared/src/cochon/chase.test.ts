import { describe, expect, it } from 'vitest';
import { seededRandom } from '../check/cards.js';
import { CHASE, CHASE_MAP, createChase, setInput, stepChase, type ChaseState } from './chase.js';

const RUNNER = 1;
const [X, Y] = [2, 3];
const settings = { headStartMs: 3000, timeLimitMs: 30_000, targetHut: 4 };
const rnd = () => seededRandom(7);

/** Run the chase in 50 ms steps until `until` (or it ends). */
function run(s: ChaseState, from: number, until: number) {
  const events = [];
  for (let t = from + 50; t <= until && !s.outcome; t += 50)
    events.push(...stepChase(s, 50, t, rnd()));
  return events;
}

describe('the chase', () => {
  it('chasers wait during the head start; the runner moves', () => {
    const s = createChase(RUNNER, [X, Y], settings, 0);
    setInput(s, RUNNER, { x: 1, y: 0 });
    setInput(s, X, { x: 1, y: 0 });
    const chaserStart = { ...s.pos[X]! };
    run(s, 0, 2000);
    expect(s.pos[X]).toEqual(chaserStart);
    expect(s.pos[RUNNER]!.x).toBeGreaterThan(CHASE_MAP.start.x + 20);
  });

  it('touching the target hut = safe', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    const hut = CHASE_MAP.huts[4]!;
    s.pos[RUNNER] = { x: hut.x - 10, y: hut.y };
    setInput(s, RUNNER, { x: 1, y: 0 });
    const events = run(s, 0, 2000);
    expect(events).toContainEqual({ type: 'safe' });
    expect(s.outcome).toBe('safe');
  });

  it('other huts are not safe', () => {
    const s = createChase(RUNNER, [X], { ...settings, targetHut: 0 }, 0);
    const other = CHASE_MAP.huts[4]!;
    s.pos[RUNNER] = { x: other.x, y: other.y };
    run(s, 0, 500);
    expect(s.outcome).toBeNull();
  });

  it('the time limit makes the runner safe automatically', () => {
    const s = createChase(RUNNER, [X], { ...settings, timeLimitMs: 2000 }, 0);
    const events = run(s, 0, 3000);
    expect(events).toContainEqual({ type: 'timeout' });
    expect(s.outcome).toBe('timeout');
  });

  it('a bonk slows the runner for a moment (and chasers must wait to bonk again)', () => {
    const s = createChase(RUNNER, [X], { ...settings, headStartMs: 0 }, 0);
    s.pos[RUNNER] = { x: 30, y: 10 };
    s.pos[X] = { x: 28, y: 10 };
    const first = stepChase(s, 50, 50, rnd());
    expect(first).toMatchObject([{ type: 'bonk', by: X }]);
    expect(s.runnerSlowUntil).toBe(50 + CHASE.slowMs);
    expect(stepChase(s, 50, 100, rnd())).toEqual([]); // cooldown
    // While slowed the runner covers less ground.
    setInput(s, RUNNER, { x: 1, y: 0 });
    const before = s.pos[RUNNER]!.x;
    stepChase(s, 100, 200, rnd());
    expect(s.pos[RUNNER]!.x - before).toBeCloseTo(CHASE.slowedSpeed * 0.1, 5);
  });

  it('everyone has the same speed limit, whatever they send', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    setInput(s, RUNNER, { x: 50, y: 0 }); // a cheeky client
    const before = s.pos[RUNNER]!.x;
    stepChase(s, 100, 100, rnd());
    expect(s.pos[RUNNER]!.x - before).toBeCloseTo(CHASE.runnerSpeed * 0.1, 5);
  });

  it('nobody walks off the map or through trees', () => {
    const s = createChase(RUNNER, [X], settings, 0);
    setInput(s, RUNNER, { x: -1, y: 0 });
    run(s, 0, 5000);
    expect(s.pos[RUNNER]!.x).toBeGreaterThanOrEqual(CHASE.bodyRadius);
    const tree = CHASE_MAP.trees[0]!;
    s.pos[RUNNER] = { x: tree.x - tree.r - 3, y: tree.y };
    setInput(s, RUNNER, { x: 1, y: 0 });
    run(s, 5000, 5400);
    const d = Math.hypot(s.pos[RUNNER]!.x - tree.x, s.pos[RUNNER]!.y - tree.y);
    expect(d).toBeGreaterThanOrEqual(tree.r + CHASE.bodyRadius - 0.01);
  });
});
