/**
 * The chase village: winding alleys, a market square, a bridge over the stream, dead
 * ends that trap you, a risky narrow shortcut, and the big tree hidden at the end.
 *
 * The walkable ground is a set of alleys ("corridors": a line between two spots, with a
 * width) and open squares. Everything else is houses, walls and water. The same layout
 * drives the server's rules, the bots' route finding, and the 3D / flat drawings.
 *
 * Units: map units (about a metre). x → east, y → south.
 */

export interface Vec {
  x: number;
  y: number;
}

export interface Circle extends Vec {
  r: number;
}

/** Spots in the village. Alleys run between them. */
const N = {
  chaserStart: { x: 10, y: 96 },
  start: { x: 10, y: 84 },
  a: { x: 10, y: 62 },
  well: { x: 42, y: 62 },
  south: { x: 42, y: 88 },
  deadSouth: { x: 66, y: 88 },
  market: { x: 42, y: 36 },
  gap: { x: 58, y: 20 },
  bend: { x: 58, y: 54 },
  east: { x: 76, y: 36 },
  deadNorth: { x: 76, y: 8 },
  bridgeW: { x: 76, y: 64 },
  bridgeE: { x: 110, y: 64 },
  deadPond: { x: 110, y: 92 },
  climb: { x: 110, y: 32 },
  deadEast: { x: 132, y: 50 },
  tree: { x: 126, y: 12 },
} as const;
export type SpotId = keyof typeof N;

/** [from, to, half-width]. Narrow ones are tight squeezes. */
const ALLEYS: [SpotId, SpotId, number][] = [
  ['chaserStart', 'start', 5],
  ['start', 'a', 5],
  ['a', 'well', 5],
  ['well', 'south', 4.5],
  ['south', 'deadSouth', 4.5], // dead end
  ['well', 'market', 5],
  ['market', 'bend', 5], // the long way round the block
  ['bend', 'east', 5],
  ['market', 'gap', 3.2],
  ['gap', 'east', 2.4], // risky shortcut: a tight squeeze between two houses
  ['east', 'deadNorth', 4.5], // dead end
  ['east', 'bridgeW', 5],
  ['bridgeW', 'bridgeE', 4], // the bridge
  ['bridgeE', 'deadPond', 4.5], // dead end by the pond
  ['bridgeE', 'climb', 5],
  ['climb', 'deadEast', 4.5], // dead end
  ['climb', 'tree', 5.5],
];

/** Open squares (bigger walkable circles). */
const SQUARES: [SpotId, number][] = [
  ['start', 6],
  ['well', 7],
  ['market', 11],
  ['east', 6.5],
  ['bridgeE', 6.5],
  ['climb', 6],
  ['tree', 10],
];

export const CHASE_MAP = {
  width: 140,
  height: 104,
  spots: N,
  alleys: ALLEYS.map(([a, b, r]) => ({ a, b, r })),
  squares: SQUARES.map(([id, r]) => ({ id, ...N[id], r })),
  start: N.start,
  /** The chasers wait here during the head start. */
  chaserStart: N.chaserStart,
  /** The big tree: touch it to be safe. */
  goal: { ...N.tree, r: 3.2 },
  /** The stream (drawn as water wherever there are no alleys; the bridge crosses it). */
  stream: { x0: 88, x1: 98 },
  /** Things in the alleys you have to dodge round. */
  obstacles: [
    { x: 42, y: 62, r: 2.4, kind: 'well' },
    { x: 37, y: 31, r: 2, kind: 'stall' },
    { x: 48, y: 39, r: 2, kind: 'stall' },
    { x: 35, y: 42, r: 2, kind: 'stall' },
    { x: 33, y: 36, r: 1.8, kind: 'stall' },
    { x: 76, y: 50, r: 1.8, kind: 'stall' },
    { x: 110, y: 48, r: 1.6, kind: 'cart' },
    { x: 26, y: 62, r: 1.4, kind: 'pot' },
  ] as (Circle & { kind: 'well' | 'stall' | 'cart' | 'pot' })[],
  /** Wandering animals: each walks a lazy loop around its spot. */
  animals: [
    { kind: 'chicken', x: 10, y: 72, rx: 2.5, ry: 6, speed: 0.9, phase: 0 },
    { kind: 'goat', x: 42, y: 36, rx: 6, ry: 5, speed: 0.45, phase: 1.5 },
    { kind: 'chicken', x: 58, y: 52, rx: 4, ry: 3, speed: 1.1, phase: 3 },
    { kind: 'chicken', x: 102, y: 64, rx: 4, ry: 2, speed: 1, phase: 2 },
    { kind: 'goat', x: 110, y: 44, rx: 2, ry: 6, speed: 0.55, phase: 4.2 },
  ] as const,
} as const;

// ------------------------------------------------------------------ geometry

const closestOnSegment = (p: Vec, a: Vec, b: Vec): Vec => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { x: a.x + dx * t, y: a.y + dy * t };
};

/** Every walkable shape as "a centre line (or point) with a radius". */
/**
 * The walkable ground as pieces: straight alley parts, curved bends and round
 * junctions. Where an alley turns a corner, both sides are cut short and joined by a
 * smooth curve, so you can run round it instead of snagging on a sharp inside corner.
 * Screens draw these same pieces.
 */
function buildPieces(): { a: Vec; b: Vec; r: number }[] {
  const touching = new Map<SpotId, { other: SpotId; r: number }[]>();
  for (const al of CHASE_MAP.alleys) {
    if (!touching.has(al.a)) touching.set(al.a, []);
    if (!touching.has(al.b)) touching.set(al.b, []);
    touching.get(al.a)!.push({ other: al.b, r: al.r });
    touching.get(al.b)!.push({ other: al.a, r: al.r });
  }
  const isSquare = (id: SpotId) => CHASE_MAP.squares.some((sq) => sq.id === id);
  const towards = (from: Vec, to: Vec, d: number): Vec => {
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: from.x + ((to.x - from.x) / len) * d, y: from.y + ((to.y - from.y) / len) * d };
  };
  /** A bend: a spot with exactly two normal-width alleys (the narrow squeeze stays tight). */
  const isBend = (spot: SpotId) => {
    const list = touching.get(spot)!;
    return list.length === 2 && !isSquare(spot) && Math.min(...list.map((l) => l.r)) >= 4;
  };
  /** How much to cut off an alley at a bend, to make room for the curve. */
  const cut = (spot: SpotId, other: SpotId) => {
    if (!isBend(spot)) return 0;
    const len = Math.hypot(N[other].x - N[spot].x, N[other].y - N[spot].y);
    return Math.min(9, len * 0.4);
  };
  const pieces: { a: Vec; b: Vec; r: number }[] = [];
  for (const al of CHASE_MAP.alleys) {
    pieces.push({
      a: towards(N[al.a], N[al.b], cut(al.a, al.b)),
      b: towards(N[al.b], N[al.a], cut(al.b, al.a)),
      r: al.r,
    });
  }
  for (const [spot, list] of touching) {
    const p = N[spot];
    if (isBend(spot)) {
      // A bend: a smooth curve (quadratic Bézier with the corner as its control point).
      const [one, two] = list as [{ other: SpotId; r: number }, { other: SpotId; r: number }];
      const p0 = towards(p, N[one.other], cut(spot, one.other));
      const p2 = towards(p, N[two.other], cut(spot, two.other));
      const r = Math.min(one.r, two.r) + 0.4;
      const STEPS = 8;
      let prev = p0;
      for (let i = 1; i <= STEPS; i++) {
        const t = i / STEPS;
        const q = {
          x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * p.x + t * t * p2.x,
          y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * p.y + t * t * p2.y,
        };
        pieces.push({ a: prev, b: q, r });
        prev = q;
      }
    } else if (list.length >= 2) {
      // A junction: rounded, a little wider than the alleys meeting there.
      pieces.push({ a: p, b: p, r: Math.max(...list.map((l) => l.r)) + 1.5 });
    } else {
      // A dead end (or the start): a round end.
      pieces.push({ a: p, b: p, r: list[0]!.r });
    }
  }
  for (const sq of CHASE_MAP.squares) pieces.push({ a: sq, b: sq, r: sq.r });
  return pieces;
}

/** Every walkable piece: a centre line (or point) with a radius. Screens draw these. */
export const WALK_PIECES: readonly { a: Vec; b: Vec; r: number }[] = buildPieces();
const SHAPES = WALK_PIECES;

/**
 * How far inside the walkable ground a point is (negative = outside, in a house or the
 * stream). Screens use it too, to know where to put houses.
 */
export function walkableDepth(p: Vec): number {
  let best = -Infinity;
  for (const s of SHAPES) {
    const c = closestOnSegment(p, s.a, s.b);
    best = Math.max(best, s.r - Math.hypot(p.x - c.x, p.y - c.y));
  }
  return best;
}

/** Keep a body of radius `body` on the walkable ground and out of the obstacles. */
export function keepWalkable(p: Vec, body: number): Vec {
  let q = { ...p };
  for (let pass = 0; pass < 2; pass++) {
    if (walkableDepth(q) < body) {
      // Pull back onto the nearest walkable shape.
      let best: { s: (typeof SHAPES)[number]; c: Vec; out: number } | null = null;
      for (const s of SHAPES) {
        const c = closestOnSegment(q, s.a, s.b);
        const out = Math.hypot(q.x - c.x, q.y - c.y) - (s.r - body);
        if (!best || out < best.out) best = { s, c, out };
      }
      if (best && best.out > 0) {
        const d = Math.hypot(q.x - best.c.x, q.y - best.c.y) || 1;
        const k = Math.max(0, best.s.r - body) / d;
        q = { x: best.c.x + (q.x - best.c.x) * k, y: best.c.y + (q.y - best.c.y) * k };
      }
    }
    for (const o of CHASE_MAP.obstacles) {
      const d = Math.hypot(q.x - o.x, q.y - o.y);
      const min = o.r + body;
      if (d < min && d > 0)
        q = { x: o.x + ((q.x - o.x) / d) * min, y: o.y + ((q.y - o.y) / d) * min };
    }
  }
  return q;
}

/**
 * Can you walk in a straight line from a to b? (Small things in the alleys can be
 * ignored: you slide round them.)
 */
export function clearLine(a: Vec, b: Vec, body: number, ignoreObstacles = false): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.8);
  for (let i = 1; i <= steps; i++) {
    const p = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps };
    if (walkableDepth(p) < body * 0.8) return false;
    if (ignoreObstacles) continue;
    for (const o of CHASE_MAP.obstacles) {
      if (Math.hypot(p.x - o.x, p.y - o.y) < o.r + body * 0.8) return false;
    }
  }
  return true;
}

// ------------------------------------------------------------------ route finding

const SPOT_IDS = Object.keys(N) as SpotId[];
const NEIGHBOURS = new Map<SpotId, SpotId[]>(SPOT_IDS.map((id) => [id, []]));
for (const al of CHASE_MAP.alleys) {
  NEIGHBOURS.get(al.a)!.push(al.b);
  NEIGHBOURS.get(al.b)!.push(al.a);
}

/** The spot nearest to p that you can walk straight to (or simply the nearest). */
function nearestSpot(p: Vec, body: number): SpotId {
  const sorted = [...SPOT_IDS].sort(
    (x, y) => Math.hypot(N[x].x - p.x, N[x].y - p.y) - Math.hypot(N[y].x - p.x, N[y].y - p.y),
  );
  return sorted.find((id) => clearLine(p, N[id], body, true)) ?? sorted[0]!;
}

/** Shortest list of spots from one spot to another (by distance). */
function route(from: SpotId, to: SpotId): SpotId[] {
  const dist = new Map<SpotId, number>([[from, 0]]);
  const prev = new Map<SpotId, SpotId>();
  const todo = new Set<SpotId>(SPOT_IDS);
  while (todo.size) {
    let cur: SpotId | null = null;
    for (const id of todo) if (dist.has(id) && (!cur || dist.get(id)! < dist.get(cur)!)) cur = id;
    if (!cur || cur === to) break;
    todo.delete(cur);
    for (const nb of NEIGHBOURS.get(cur)!) {
      const d = dist.get(cur)! + Math.hypot(N[nb].x - N[cur].x, N[nb].y - N[cur].y);
      if (d < (dist.get(nb) ?? Infinity)) {
        dist.set(nb, d);
        prev.set(nb, cur);
      }
    }
  }
  const path: SpotId[] = [to];
  while (path[0] !== from && prev.has(path[0]!)) path.unshift(prev.get(path[0]!)!);
  return path[0] === from ? path : [from, to];
}

/**
 * Where to head next to get from `from` to `to` through the alleys: `to` itself if
 * the way is clear, otherwise the furthest spot along the route you can walk straight to.
 */
export function nextWaypoint(from: Vec, to: Vec, body: number): Vec {
  if (clearLine(from, to, body, true)) return to;
  const path = route(nearestSpot(from, body), nearestSpot(to, body));
  for (let i = path.length - 1; i >= 0; i--) {
    const spot = N[path[i]!];
    if (Math.hypot(spot.x - from.x, spot.y - from.y) < 1.5) break; // already here
    if (clearLine(from, spot, body, true)) return spot;
  }
  // Standing on a spot: head for the next one along the route.
  return N[path[Math.min(1, path.length - 1)]!];
}
