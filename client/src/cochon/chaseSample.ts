/**
 * Smooth chase movement: screens draw between the last two server snapshots, so it
 * stays fluid on weak connections (and in low data mode, which gets half the frames).
 */
import { CHASE_MAP, animalAt, type ChaseSnapshot } from '@fgn/shared';
import type { ChaseFrame } from './useCochonTable';

export interface Pose {
  x: number;
  y: number;
  heading: number;
  /** Map units per second (for running animations). */
  speed: number;
}

export interface ChaseSample {
  snap: ChaseSnapshot;
  poses: Map<number, Pose>;
  animals: { kind: 'chicken' | 'goat'; x: number; y: number; heading: number }[];
}

const lerpAngle = (a: number, b: number, t: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

export function sampleChase(frames: ChaseFrame[], now = performance.now()): ChaseSample | null {
  const latest = frames.at(-1);
  if (!latest) return null;
  const prev = frames.length > 1 ? frames[0]! : latest;
  const span = Math.max(1, latest.at - prev.at);
  const t = Math.min(1, (now - latest.at) / span);
  const serverSpan = Math.max(1, latest.snap.t - prev.snap.t);
  const before = new Map(prev.snap.pos.map((p) => [p[0], p]));
  const poses = new Map<number, Pose>();
  for (const [id, x, y, h] of latest.snap.pos) {
    const [, px, py, ph] = before.get(id) ?? [id, x, y, h];
    poses.set(id, {
      x: px + (x - px) * t,
      y: py + (y - py) * t,
      heading: lerpAngle(ph, h, t),
      speed: (Math.hypot(x - px, y - py) / serverSpan) * 1000,
    });
  }
  const serverTime = prev.snap.t + (latest.snap.t - prev.snap.t) * t;
  const animals = CHASE_MAP.animals.map((a, i) => ({
    kind: a.kind,
    ...animalAt(i, serverTime - latest.snap.startedAt),
  }));
  return { snap: latest.snap, poses, animals };
}
