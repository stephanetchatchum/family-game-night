/**
 * Chase steering (3D): turn the joystick into a running direction.
 *
 * "Run where you point": pushing the stick up-right makes your character run up-right
 * of the view you had when your thumb touched the stick, then keep going that way. The
 * direction is measured from that moment's view ("aim"), so it stays steady while the
 * camera swings round behind you. Lift your thumb and press again to aim afresh.
 * A sudden jump in direction (keys on a laptop) also takes a fresh aim.
 */
export interface SteerState {
  /** Which way the character is running (map radians). */
  heading: number;
  /** The camera direction when the thumb touched the stick (null = not touching). */
  aim: number | null;
  lastRel: number | null;
}

/** Fastest turn, radians per second (about half a turn in 0.4 s). */
const TURN_SPEED = 8;
/** Pushes this close to straight up count as straight up (a wobbly thumb). */
const STRAIGHT = 0.18;
const DEAD_ZONE = 0.2;

/**
 * One step. `stick` is the joystick (x right, y down, length ≤ 1); `cameraYaw` is where
 * the camera looks now. Returns the map direction to run (length = how far the stick
 * is pushed).
 */
export function steer(
  state: SteerState,
  stick: { x: number; y: number },
  cameraYaw: number,
  dt: number,
): { x: number; y: number } {
  const mag = Math.min(1, Math.hypot(stick.x, stick.y));
  if (mag <= DEAD_ZONE) {
    state.aim = null;
    state.lastRel = null;
    return { x: 0, y: 0 };
  }
  let rel = Math.atan2(stick.x, -stick.y); // 0 = up, + = right
  if (state.lastRel !== null && Math.abs(rel - state.lastRel) > 0.6) state.aim = null;
  state.lastRel = rel;
  if (state.aim === null) state.aim = cameraYaw;
  if (Math.abs(rel) < STRAIGHT) rel = 0;
  let diff = state.aim + rel - state.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const maxTurn = TURN_SPEED * dt;
  state.heading += Math.max(-maxTurn, Math.min(maxTurn, diff));
  return { x: Math.cos(state.heading) * mag, y: Math.sin(state.heading) * mag };
}
