/**
 * Chase smoothing on a slow connection: 125 ms each way (250 ms round trip), server
 * updates 15 times a second. Your own character must move smoothly forward, never be
 * dragged back, and stay close to where the server has you.
 */
import { describe, expect, it } from 'vitest';
import {
  chaseSnapshot,
  createChase,
  seededRandom,
  setInput,
  stepChase,
  type ChaseSnapshot,
} from '@fgn/shared';
import { ChaseSmoother } from './chaseSample';
import type { ChaseFrame } from './useCochonTable';

const ME = 1;
const ONE_WAY = 125;

function simulate(jitter: number) {
  const random = seededRandom(5);
  const server = createChase(
    ME,
    [2],
    { headStartMs: 60_000, timeLimitMs: 120_000, autoFlap: false },
    0,
  );
  const input = { current: { x: 0, y: 0 } };
  const PRESS = 400; // start running north once the chase is on screen
  const smoother = new ChaseSmoother(ME, input);
  const frames: ChaseFrame[] = [];
  const inFlight: { arrive: number; snap: ChaseSnapshot }[] = [];
  const drawnY: number[] = [];
  let lastStep = 0;
  for (let t = 0; t <= 1500; t += 16) {
    if (t >= PRESS) input.current = { x: 0, y: -1 };
    // The server gets my input ONE_WAY ms after I press.
    if (t >= PRESS + ONE_WAY) setInput(server, ME, { x: 0, y: -1 });
    if (t - lastStep >= 66) {
      stepChase(server, t - lastStep, t, random);
      lastStep = t;
      const extra = jitter ? Math.floor(random() * jitter) : 0;
      inFlight.push({ arrive: t + ONE_WAY + extra, snap: chaseSnapshot(server, t) });
    }
    for (let i = inFlight.length - 1; i >= 0; i--) {
      if (inFlight[i]!.arrive <= t) {
        frames.push({ at: t, snap: inFlight[i]!.snap });
        inFlight.splice(i, 1);
      }
    }
    frames.sort((a, b) => a.snap.t - b.snap.t);
    if (frames.length > 20) frames.shift();
    if (!frames.length) continue;
    const s = smoother.sample(frames, t);
    drawnY.push(s!.poses.get(ME)!.y);
  }
  return { drawnY, serverY: server.pos[ME]!.y };
}

describe('chase smoothing on a slow connection', () => {
  it.each([0, 80, 300])('moves smoothly forward, never dragged back (jitter %i ms)', (jitter) => {
    const { drawnY, serverY } = simulate(jitter);
    // Running north = y keeps going down. Never back by more than a hair.
    for (let i = 1; i < drawnY.length; i++) {
      expect(drawnY[i]! - drawnY[i - 1]!).toBeLessThan(0.05);
    }
    // Ahead of the server's (late) word by about one round trip, not stuck behind it.
    const last = drawnY.at(-1)!;
    expect(serverY - last).toBeGreaterThan(-0.5);
    expect(serverY - last).toBeLessThan(6);
  });
});
