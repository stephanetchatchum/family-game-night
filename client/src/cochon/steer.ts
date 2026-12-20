/**
 * Chase steering (3D): turn the joystick into a running direction.
 *
 * "Up is always forward": pushing the stick straight up runs the way your character
 * faces. Push sideways to turn: the further round you push, the further you turn
 * (right = a quarter turn right, down = turn around), then you run straight that way.
 * Bring your thumb back towards up and the new direction is kept, so "up" carries on
 * the way you now face, never back the old way. Nothing depends on the camera, so a
 * camera still swinging round (or a slow connection) can't pull you sideways.
 */
export interface SteerState {
  /** Which way the character is running (map radians). */
  heading: number;
  /** The direction "up" means for this push (null = thumb lifted). */
  aim: number | null;
  lastRel: number | null;
}

/** Fastest turn, radians per second (a quarter turn in about 0.25 s). */
const TURN_SPEED = 6.5;
/** Pushes this close to straight up count as straight up (a wobbly thumb). */
const STRAIGHT = 0.25;
const DEAD_ZONE = 0.2;

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/**
 * One step. `stick` is the joystick (x right, y down, length ≤ 1). Returns the map
 * direction to run (length = how far the stick is pushed).
 */
export function steer(
  state: SteerState,
  stick: { x: number; y: number },
  dt: number,
): { x: number; y: number } {
  const mag = Math.min(1, Math.hypot(stick.x, stick.y));
  if (mag <= DEAD_ZONE) {
    state.aim = null;
    state.lastRel = null;
    return { x: 0, y: 0 };
  }
  let rel = Math.atan2(stick.x, -stick.y); // 0 = up, + = right, ±π = down
  if (Math.abs(rel) < STRAIGHT) rel = 0;
  if (state.aim === null) state.aim = state.heading;
  const last = state.lastRel;
  state.lastRel = rel;
  let diff = wrap(state.aim + rel - state.heading);
  // Thumb easing back towards up (same side): keep the direction reached, don't turn back.
  if (
    last !== null &&
    last !== 0 &&
    rel * last >= 0 &&
    Math.abs(rel) < Math.abs(last) - 0.01 &&
    diff * Math.sign(last) <= 0.001
  ) {
    state.aim = state.heading - rel;
    diff = 0;
  }
  const maxTurn = TURN_SPEED * dt;
  state.heading = wrap(state.heading + Math.max(-maxTurn, Math.min(maxTurn, diff)));
  return { x: Math.cos(state.heading) * mag, y: Math.sin(state.heading) * mag };
}
