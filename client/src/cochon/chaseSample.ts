/**
 * Smooth chase movement.
 *
 *  - Other players are drawn a little in the past (RENDER_DELAY_MS), between the two
 *    server snapshots around that moment. Snapshots arrive unevenly over the internet;
 *    drawing slightly behind means there is always a "next" position to glide toward,
 *    so nobody moves in steps.
 *  - Your own character moves the moment you push the joystick (prediction), using the
 *    same movement rules as the server, and is gently pulled back if the server
 *    disagrees (a flap, a stumble, a wall).
 */
import { CHASE, CHASE_MAP, animalAt, stepBody, type ChaseSnapshot, type Vec } from '@fgn/shared';
import type { ChaseFrame } from './useCochonTable';

/**
 * How far behind the server's latest news to draw the others: enough to cover the
 * unevenness of this connection (measured), so there's always a next position to glide
 * to. A steady connection gets about 0.1 s; a bumpy one up to 0.7 s.
 */
export function renderDelay(frames: ChaseFrame[]): number {
  const offset = serverOffset(frames);
  let worst = 0;
  // How much later than the quickest one each snapshot arrived.
  for (const f of frames) worst = Math.max(worst, offset - (f.snap.t - f.at));
  return Math.min(700, Math.max(100, worst + 70));
}
/** Never guess further ahead than this when news is late. */
const MAX_EXTRAPOLATE_MS = 150;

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

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpAngle = (a: number, b: number, t: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

/** Server clock minus our clock, using the fastest-arriving snapshots seen. */
function serverOffset(frames: ChaseFrame[]): number {
  let best = -Infinity;
  for (const f of frames) best = Math.max(best, f.snap.t - f.at);
  return best;
}

/** Everyone's positions at server time `t` (between snapshots, or a short guess ahead). */
function posesAt(frames: ChaseFrame[], t: number): Map<number, Pose> {
  let a = frames[0]!;
  let b = frames[frames.length - 1]!;
  for (let i = frames.length - 1; i > 0; i--) {
    if (frames[i - 1]!.snap.t <= t) {
      a = frames[i - 1]!;
      b = frames[i]!;
      break;
    }
  }
  const span = Math.max(1, b.snap.t - a.snap.t);
  // Past the newest snapshot: carry on in the same direction, briefly.
  const k = Math.min((t - a.snap.t) / span, 1 + MAX_EXTRAPOLATE_MS / span);
  const before = new Map(a.snap.pos.map((p) => [p[0], p]));
  const poses = new Map<number, Pose>();
  for (const [id, x, y, h] of b.snap.pos) {
    const [, ax, ay, ah] = before.get(id) ?? [id, x, y, h];
    poses.set(id, {
      x: lerp(ax, x, Math.max(0, k)),
      y: lerp(ay, y, Math.max(0, k)),
      heading: lerpAngle(ah, h, Math.min(1, Math.max(0, k))),
      speed: (Math.hypot(x - ax, y - ay) / span) * 1000,
    });
  }
  return poses;
}

/** One per screen: remembers where it drew your own character. */
export class ChaseSmoother {
  private me: (Vec & { heading: number }) | null = null;
  private lastNow = 0;
  /** Where I was drawn recently (local time), to compare with the server's late news. */
  private history: { t: number; x: number; y: number }[] = [];
  private lastServerT = 0;
  private correction = { x: 0, y: 0 };

  constructor(
    private readonly myId: number,
    /** Your current joystick direction, in map space (length ≤ 1). */
    private readonly input: { current: Vec },
  ) {}

  sample(frames: ChaseFrame[], now = performance.now()): ChaseSample | null {
    const latest = frames.at(-1);
    if (!latest) return null;
    const offset = serverOffset(frames);
    const renderT = now + offset - renderDelay(frames);
    const poses = posesAt(frames, renderT);
    const snap = latest.snap;

    // Your own character: move now, using the same rules as the server. The server's
    // word about me is always a round trip old, so compare it with where I was
    // (my recent path), not where I am: if it matches somewhere on that path, all is
    // well. If not (a flap, a stumble, a wall), ease the difference in once.
    const server = snap.pos.find((p) => p[0] === this.myId);
    const dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 0;
    this.lastNow = now;
    const mayMove =
      !snap.outcome && (this.myId === snap.runnerId || (snap.chasersMove && !!server));
    if (server && mayMove) {
      const isRunner = this.myId === snap.runnerId;
      let speed: number = isRunner ? CHASE.runnerSpeed : CHASE.chaserSpeed;
      if (snap.boosting.includes(this.myId)) {
        speed *= isRunner ? CHASE.runnerBoost.factor : CHASE.chaserBoost.factor;
      }
      if (snap.slowed.includes(this.myId)) speed = Math.min(speed, CHASE.slowedSpeed);
      const dir = this.input.current;
      if (!this.me) this.me = { x: server[1], y: server[2], heading: server[3] };
      const moved = stepBody(this.me, dir, speed, dt);
      const moving = Math.hypot(dir.x, dir.y) > 0.1;
      this.history.push({ t: now, x: moved.x, y: moved.y });
      while (this.history.length && now - this.history[0]!.t > 1500) this.history.shift();

      if (snap.t !== this.lastServerT) {
        this.lastServerT = snap.t;
        let best = Infinity;
        let bx = 0;
        let by = 0;
        for (const h of this.history) {
          const d = Math.hypot(h.x - server[1], h.y - server[2]);
          if (d < best) {
            best = d;
            bx = server[1] - h.x;
            by = server[2] - h.y;
          }
        }
        if (best > 6) {
          // Far off (e.g. after a long freeze): jump to the server's word.
          this.correction = { x: 0, y: 0 };
          moved.x = server[1];
          moved.y = server[2];
          this.history = [];
        } else if (best > 0.6) {
          this.correction = { x: bx, y: by };
        }
      }
      // Apply any correction gently (about a quarter of a second).
      const k = Math.min(1, dt * 4);
      const cx = this.correction.x * k;
      const cy = this.correction.y * k;
      this.correction = { x: this.correction.x - cx, y: this.correction.y - cy };
      const fixed = stepBody({ x: moved.x + cx, y: moved.y + cy }, { x: 0, y: 0 }, 0, 0);
      for (const h of this.history) {
        h.x += cx;
        h.y += cy;
      }
      this.me = {
        x: fixed.x,
        y: fixed.y,
        heading: moving ? Math.atan2(dir.y, dir.x) : this.me.heading,
      };
      poses.set(this.myId, { ...this.me, speed: moving ? speed * Math.hypot(dir.x, dir.y) : 0 });
    } else {
      this.me = null;
      this.history = [];
    }

    const serverNow = renderT - snap.startedAt;
    const animals = CHASE_MAP.animals.map((a, i) => ({ kind: a.kind, ...animalAt(i, serverNow) }));
    return { snap, poses, animals };
  }
}

/** For the HUD (timer, distances): no prediction needed. */
export function sampleChase(frames: ChaseFrame[], now = performance.now()): ChaseSample | null {
  const latest = frames.at(-1);
  if (!latest) return null;
  const renderT = now + serverOffset(frames) - renderDelay(frames);
  const animals = CHASE_MAP.animals.map((a, i) => ({
    kind: a.kind,
    ...animalAt(i, renderT - latest.snap.startedAt),
  }));
  return { snap: latest.snap, poses: posesAt(frames, renderT), animals };
}
