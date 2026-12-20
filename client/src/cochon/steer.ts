/**
 * Chase steering (3D): turn the joystick into a running direction.
 *
 * "Up is always forward": pushing the stick straight up runs the way your character
 * faces. Push sideways to turn: the further round you push, the further you turn
 * (right = a quarter turn right at once, down = turn around). Keep holding to the side
 * and you keep turning, smoothly, for curved alleys; let go towards up to run straight.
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
/** Held to the side past this angle, the turn carries on... */
const KEEP_FROM = 0.5;
/** ...at up to this speed, radians per second (about a third of a turn a second). */
const KEEP_TURN_SPEED = 2.2;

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
  // Turn done but still holding well to the side: keep turning (round a curve). The
  // further to the side, the faster (diagonal = gentle, full left/right = brisk).
  // Pulling down only turns you round once.
  const side = Math.abs(rel);
  if (side > KEEP_FROM && side < 2.6 && Math.abs(diff) < 0.05) {
    const k = Math.min(1, (side - KEEP_FROM) / (Math.PI / 2 - KEEP_FROM));
    state.aim += Math.sign(rel) * KEEP_TURN_SPEED * k * dt;
    diff = wrap(state.aim + rel - state.heading);
  }
  const maxTurn = TURN_SPEED * dt;
  state.heading = wrap(state.heading + Math.max(-maxTurn, Math.min(maxTurn, diff)));
  return { x: Math.cos(state.heading) * mag, y: Math.sin(state.heading) * mag };
}
