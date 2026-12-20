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
const start = (): SteerState => ({ heading: -Math.PI / 2, aim: null, lastRel: null });

/** The camera swings round behind the runner, like Chase3D does. */
function follow(yaw: number, heading: number, dt: number) {
  let d = heading - yaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return yaw + d * Math.min(1, dt * 2.6);
}

describe('chase steering: run where you point', () => {
  it('holding the stick right turns a quarter turn, then runs straight (no spinning)', () => {
    const s = start();
    let yaw = s.heading;
    for (let i = 0; i < 90; i++) {
      steer(s, { x: 1, y: 0 }, yaw, DT); // 3 seconds of "right"
      yaw = follow(yaw, s.heading, DT);
    }
    expect(s.heading - -Math.PI / 2).toBeCloseTo(Math.PI / 2, 2);
  });

  it('a slightly wobbly thumb still runs straight', () => {
    const s = start();
    for (let i = 0; i < 60; i++) steer(s, { x: 0.12, y: -0.95 }, -Math.PI / 2, DT);
    expect(s.heading).toBeCloseTo(-Math.PI / 2, 5);
  });

  it('lifting the thumb, then pushing again, aims from the new view', () => {
    const s = start();
    for (let i = 0; i < 30; i++) steer(s, { x: 1, y: 0 }, -Math.PI / 2, DT);
    steer(s, { x: 0, y: 0 }, 0, DT); // thumb lifted; camera now faces east (0)
    for (let i = 0; i < 30; i++) steer(s, { x: 0, y: -1 }, 0, DT); // "up" = east now
    expect(s.heading).toBeCloseTo(0, 2);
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
      const dir = steer(s, { x: Math.sin(arrow), y: -Math.cos(arrow) }, yaw, DT);
      setInput(chase, 1, dir);
      stepChase(chase, DT * 1000, t, random);
      yaw = follow(yaw, s.heading, DT);
    }
    expect(chase.outcome).toBe('safe');
    expect(t).toBeLessThan(25_000);
  });
});
