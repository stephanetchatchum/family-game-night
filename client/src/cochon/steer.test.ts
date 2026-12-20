import { describe, expect, it } from 'vitest';
import {
  CHASE,
  CHASE_MAP,
  createChase,
  nextWaypoint,
  seededRandom,
  setInput,
  stepChase,
} from '@fgn/shared';
import { steer, type SteerState } from './steer';

const DT = 1 / 30;
const NORTH = -Math.PI / 2;
const start = (): SteerState => ({ heading: NORTH, aim: null, lastRel: null });
const stickAt = (rel: number) => ({ x: Math.sin(rel), y: -Math.cos(rel) });

/** The camera swings round behind the runner, like Chase3D does. */
function follow(yaw: number, heading: number, dt: number) {
  let d = heading - yaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return yaw + d * Math.min(1, dt * 2.6);
}

describe('chase steering: up is always forward', () => {
  it('holding the stick right turns a quarter turn, then runs straight (no spinning)', () => {
    const s = start();
    for (let i = 0; i < 90; i++) steer(s, { x: 1, y: 0 }, DT);
    expect(s.heading - NORTH).toBeCloseTo(Math.PI / 2, 2);
  });

  it('turning right, then sliding the thumb back to up, keeps going the new way', () => {
    const s = start();
    for (let i = 0; i < 30; i++) steer(s, stickAt(Math.PI / 2), DT);
    for (let i = 0; i <= 20; i++) steer(s, stickAt((Math.PI / 2) * (1 - i / 20)), DT);
    for (let i = 0; i < 30; i++) steer(s, stickAt(0), DT);
    expect(s.heading).toBeCloseTo(0, 2); // east, not back north
  });

  it('pushing straight up always runs forward, whatever the camera does', () => {
    const s = start();
    for (let i = 0; i < 30; i++) steer(s, { x: 1, y: 0 }, DT); // turn east
    steer(s, { x: 0, y: 0 }, DT); // thumb lifted
    for (let i = 0; i < 30; i++) steer(s, { x: 0, y: -1 }, DT);
    expect(s.heading).toBeCloseTo(0, 2);
  });

  it('a slightly wobbly thumb still runs straight', () => {
    const s = start();
    for (let i = 0; i < 60; i++) steer(s, { x: i % 2 ? 0.2 : -0.2, y: -0.95 }, DT);
    expect(s.heading).toBeCloseTo(NORTH, 5);
  });

  it('pulling down turns right round, even if the thumb wobbles across the bottom', () => {
    const s = start();
    for (let i = 0; i < 60; i++) steer(s, { x: i % 2 ? 0.05 : -0.05, y: 1 }, DT);
    expect(Math.abs(Math.cos(s.heading - NORTH) + 1)).toBeLessThan(0.01); // facing south
  });

  it('a player pointing the thumb along the arrow gets through the village to the tree', () => {
    const random = seededRandom(3);
    const chase = createChase(1, [], { headStartMs: 0, timeLimitMs: 120_000, autoFlap: false }, 0);
    const s = start();
    let yaw = s.heading;
    let t = 0;
    while (!chase.outcome && t < 60_000) {
      t += DT * 1000;
      const me = chase.pos[1]!;
      const next = nextWaypoint(me, CHASE_MAP.goal, CHASE.bodyRadius);
      // The arrow on screen, relative to the camera; the thumb points the same way.
      const arrow = Math.atan2(next.y - me.y, next.x - me.x) - yaw;
      const dir = steer(s, stickAt(arrow), DT);
      setInput(chase, 1, dir);
      stepChase(chase, DT * 1000, t, random);
      yaw = follow(yaw, s.heading, DT);
    }
    expect(chase.outcome).toBe('safe');
    expect(t).toBeLessThan(25_000);
  });
});
