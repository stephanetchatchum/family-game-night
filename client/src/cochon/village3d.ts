/**
 * Builds the chase village in 3D from the shared layout (chaseMap.ts): dirt alleys,
 * squares, the stream and its bridge, and houses filling every space between alleys.
 *
 * Houses, bushes and trees use "instanced" meshes (one draw call for hundreds of
 * copies), so cheap phones can cope. Everything is plain low-poly shapes for now;
 * real models can replace the parts later.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHASE_MAP, WALK_PIECES, seededRandom, walkableDepth } from '@fgn/shared';
import { placeModel, widthAt, type ModelName, type Models, type Placement } from './models';

const mat = (color: THREE.ColorRepresentation, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

/** Many copies of one shape, each with its own position, size, turn and colour. */
class Batch {
  private items: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  constructor(
    private geo: THREE.BufferGeometry,
    private material: THREE.Material,
  ) {}
  add(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rotY: number,
    color: string,
  ) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
      new THREE.Vector3(sx, sy, sz),
    );
    this.items.push({ m, c: new THREE.Color(color) });
  }
  build(scene: THREE.Scene) {
    // One mesh per area of the village, so areas out of view aren't drawn at all.
    const areas = new Map<string, { m: THREE.Matrix4; c: THREE.Color }[]>();
    const pos = new THREE.Vector3();
    for (const it of this.items) {
      pos.setFromMatrixPosition(it.m);
      const key = areaKey(pos.x, pos.z);
      if (!areas.has(key)) areas.set(key, []);
      areas.get(key)!.push(it);
    }
    for (const list of areas.values()) {
      const mesh = new THREE.InstancedMesh(this.geo, this.material, list.length);
      list.forEach((it, i) => {
        mesh.setMatrixAt(i, it.m);
        mesh.setColorAt(i, it.c);
      });
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  }
}

/** The village is split into areas this big, for skipping what's out of view. */
const AREA = 55;
export const areaKey = (x: number, z: number) => `${Math.floor(x / AREA)},${Math.floor(z / AREA)}`;

const pick = <T>(list: readonly T[], r: () => number) => list[Math.floor(r() * list.length)]!;

export function buildVillage(scene: THREE.Scene, models: Models | null) {
  /** Model placements, added at the end (one draw call per model part). */
  const placed = new Map<ModelName, Placement[]>();
  const put = (name: ModelName, p: Placement) => {
    if (!placed.has(name)) placed.set(name, []);
    placed.get(name)!.push(p);
  };
  const W = CHASE_MAP.width;
  const H = CHASE_MAP.height;
  const r = seededRandom(20261219);
  const { x0, x1 } = CHASE_MAP.stream;

  // Sky, light and haze: a warm evening.
  scene.background = new THREE.Color('#f2a65a');
  scene.fog = new THREE.Fog('#eaa06c', 30, 95);
  scene.add(new THREE.HemisphereLight('#ffe7c2', '#4d3a3a', 1.5));
  const sun = new THREE.DirectionalLight('#ffcf8a', 1.5);
  sun.position.set(-40, 50, 30);
  scene.add(sun);

  // Ground: grass, with the stream running north–south.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W + 120, H + 120), mat('#86924a'));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(W / 2, 0, H / 2);
  scene.add(ground);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(x1 - x0, H + 120),
    new THREE.MeshLambertMaterial({ color: '#3f86b5', emissive: '#12304a' }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set((x0 + x1) / 2, 0.015, H / 2);
  scene.add(water);
  // Reeds along the banks.
  const reeds = new Batch(new THREE.ConeGeometry(0.15, 1.2, 4), mat('#5f7d36'));
  for (let z = -30; z < H + 30; z += 1.6) {
    for (const x of [x0 - 0.4, x1 + 0.4]) {
      if (walkableDepth({ x, y: z }) > -1) continue;
      reeds.add(
        x + (r() - 0.5),
        0.6,
        z + (r() - 0.5),
        1,
        0.7 + r() * 0.6,
        1,
        0,
        pick(['#5f7d36', '#6e8c3c'], r),
      );
    }
  }
  reeds.build(scene);

  // Dirt alleys and squares (slightly raised so they sit on the grass).
  const dirt = mat('#c99a62');
  for (const al of CHASE_MAP.alleys) {
    const a = CHASE_MAP.spots[al.a];
    const b = CHASE_MAP.spots[al.b];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const isBridge = (a.x < x0 && b.x > x1) || (b.x < x0 && a.x > x1);
    void len;
    if (isBridge) {
      // A wooden bridge over the water, with rails.
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(x1 - x0 + 4, 0.3, al.r * 2),
        mat('#8b5a2b'),
      );
      bridge.position.set((x0 + x1) / 2, 0.2, a.y);
      scene.add(bridge);
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 4, 0.2, 0.2), mat('#6b4423'));
        rail.position.set((x0 + x1) / 2, 1.1, a.y + side * (al.r - 0.2));
        scene.add(rail);
        for (let x = x0 - 2; x <= x1 + 2; x += 2.4) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.1, 0.2), mat('#6b4423'));
          post.position.set(x, 0.6, a.y + side * (al.r - 0.2));
          scene.add(post);
        }
      }
    }
  }
  // The dirt: every walkable piece (straight parts, curved bends, round junctions),
  // each a strip with round ends, so curves and corners look smooth.
  const discGeo = new THREE.CircleGeometry(1, 20);
  const discs = new THREE.InstancedMesh(discGeo, dirt, WALK_PIECES.length * 2);
  let n = 0;
  const disc = (x: number, z: number, rad: number) => {
    discs.setMatrixAt(
      n++,
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0.03 + (n % 7) * 0.0005, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2),
        new THREE.Vector3(rad, rad, 1),
      ),
    );
  };
  const strips: THREE.BufferGeometry[] = [];
  for (const pc of WALK_PIECES) {
    const len = Math.hypot(pc.b.x - pc.a.x, pc.b.y - pc.a.y);
    disc(pc.a.x, pc.a.y, pc.r);
    if (len > 0.01) {
      disc(pc.b.x, pc.b.y, pc.r);
      const strip = new THREE.PlaneGeometry(len, pc.r * 2);
      strip.rotateZ(-Math.atan2(pc.b.y - pc.a.y, pc.b.x - pc.a.x));
      strip.rotateX(-Math.PI / 2);
      strip.translate((pc.a.x + pc.b.x) / 2, 0.03, (pc.a.y + pc.b.y) / 2);
      strips.push(strip);
    }
  }
  discs.count = n;
  scene.add(discs);
  // All the straight road pieces as one shape: one draw call instead of dozens.
  scene.add(new THREE.Mesh(mergeGeometries(strips), dirt));

  // Houses, garden walls, bushes and trees fill everything that isn't an alley.
  const unit = new THREE.CylinderGeometry(1, 1, 1, 9);
  const roundWalls = new Batch(unit, mat('#ffffff'));
  const thatch = new Batch(new THREE.ConeGeometry(1, 1, 9), mat('#ffffff'));
  const boxWalls = new Batch(new THREE.BoxGeometry(1, 1, 1), mat('#ffffff'));
  const tinRoofs = new Batch(new THREE.ConeGeometry(0.75, 1, 4), mat('#ffffff'));
  const doors = new Batch(new THREE.BoxGeometry(1, 1, 1), mat('#3b2416'));
  const bushes = new Batch(new THREE.IcosahedronGeometry(1, 0), mat('#ffffff'));
  const lowWalls = new Batch(new THREE.BoxGeometry(1, 1, 1), mat('#ffffff'));
  const trunks = new Batch(new THREE.CylinderGeometry(0.25, 0.4, 1, 6), mat('#6b4423'));
  const fronds = new Batch(new THREE.ConeGeometry(1, 1, 7), mat('#ffffff'));
  const mudColours = ['#b9774a', '#c48655', '#a8693f', '#d19a68', '#e0c39a'];
  const thatchColours = ['#a8803e', '#b8904a', '#93702f'];
  const tinColours = ['#9aa3a8', '#8d5a3c', '#b04a3a', '#6f8f9a'];

  /** Which way to the nearest alley (so doors face it). */
  const faceAlley = (x: number, z: number) => {
    let best = { d: -Infinity, a: 0 };
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const d = walkableDepth({ x: x + Math.cos(a) * 4, y: z + Math.sin(a) * 4 });
      if (d > best.d) best = { d, a };
    }
    return best.a;
  };

  const STEP = 5.5;
  for (let gx = -20; gx < W + 20; gx += STEP) {
    for (let gz = -20; gz < H + 20; gz += STEP) {
      const x = gx + (r() - 0.5) * 2;
      const z = gz + (r() - 0.5) * 2;
      if (x > x0 - 2.5 && x < x1 + 2.5) continue; // the stream
      const depth = walkableDepth({ x, y: z });
      if (depth > -1.6) continue; // in or right next to an alley
      if (depth > -3.4) {
        // The edge of an alley: a bush or a bit of low mud wall.
        if (r() < 0.55) {
          const s = 0.8 + r() * 0.7;
          if (models) {
            put(pick(['plant_bushLarge', 'plant_bush', 'plant_bushLarge'] as const, r), {
              x,
              z,
              h: 1 + r() * 0.8,
              rot: r() * 6,
              wide: 1.2,
            });
          } else {
            bushes.add(
              x,
              s * 0.6,
              z,
              s,
              s * 0.8,
              s,
              r() * 6,
              pick(['#4f7a32', '#5e8c3a', '#3f6b2c'], r),
            );
          }
        } else {
          lowWalls.add(
            x,
            0.6,
            z,
            3.2,
            1.2,
            0.6,
            faceAlley(x, z) + Math.PI / 2,
            pick(mudColours, r),
          );
        }
        continue;
      }
      const roll = r();
      if (models && roll < 0.2) {
        put(pick(['tree_palmTall', 'tree_palmBend', 'tree_palmTall'] as const, r), {
          x,
          z,
          h: 6 + r() * 4,
          rot: r() * 6,
        });
      } else if (models && roll < 0.27) {
        // A big shady mango tree.
        put('tree_fat', { x, z, h: 6 + r() * 2, rot: r() * 6, wide: 1.3 });
      } else if (models && roll < 0.3) {
        // A little garden: corn, a log pile, a stump.
        for (let k = 0; k < 2; k++) {
          put('crops_cornStageD', {
            x: x - 1.5 + (k % 3) * 1.5,
            z: z - 0.8 + Math.floor(k / 3) * 1.6,
            h: 2 + r() * 0.5,
            rot: r() * 6,
          });
        }
        put(r() < 0.5 ? 'log_stack' : 'stump_round', {
          x: x + 2.5,
          z: z + 1.5,
          h: 0.9,
          rot: r() * 6,
        });
      } else if (!models && roll < 0.18) {
        // A palm tree.
        const h = 4 + r() * 3;
        trunks.add(x, h / 2, z, 1, h, 1, 0, '#6b4423');
        for (let k = 0; k < 3; k++) {
          fronds.add(
            x,
            h + 0.2 - k * 0.3,
            z,
            2.4 - k * 0.4,
            0.8,
            2.4 - k * 0.4,
            k,
            pick(['#3f7a35', '#4c8c3b'], r),
          );
        }
      } else if (roll < 0.6) {
        // A round mud hut with a thatched roof.
        const s = 1.6 + r() * 0.8;
        const wallH = 2.2 + r() * 0.5;
        roundWalls.add(x, wallH / 2, z, s, wallH, s, 0, pick(mudColours, r));
        thatch.add(
          x,
          wallH + s * 0.75,
          z,
          s * 1.35,
          s * 1.5,
          s * 1.35,
          r() * 6,
          pick(thatchColours, r),
        );
        const a = faceAlley(x, z);
        doors.add(x + Math.cos(a) * s, 0.8, z + Math.sin(a) * s, 0.3, 1.6, 0.9, -a, '#3b2416');
      } else {
        // A square house with a tin roof.
        const w = 3 + r() * 1.5;
        const d = 2.6 + r() * 1.2;
        const wallH = 2.4 + r() * 0.6;
        const a = faceAlley(x, z);
        boxWalls.add(x, wallH / 2, z, w, wallH, d, -a, pick(mudColours, r));
        tinRoofs.add(
          x,
          wallH + 0.55,
          z,
          w * 0.95,
          1.1,
          d * 0.95,
          -a + Math.PI / 4,
          pick(tinColours, r),
        );
        doors.add(
          x + Math.cos(a) * (w / 2),
          0.8,
          z + Math.sin(a) * (w / 2),
          0.3,
          1.6,
          0.9,
          -a,
          '#3b2416',
        );
      }
    }
  }
  for (const b of [
    roundWalls,
    thatch,
    boxWalls,
    tinRoofs,
    doors,
    bushes,
    lowWalls,
    trunks,
    fronds,
  ]) {
    b.build(scene);
  }

  if (models) {
    // Tufts of grass, flowers and stones along the edges of the alleys.
    for (let gx = 0; gx < W; gx += 2.2) {
      for (let gz = 0; gz < H; gz += 2.2) {
        const x = gx + (r() - 0.5) * 1.5;
        const z = gz + (r() - 0.5) * 1.5;
        if (x > x0 - 1 && x < x1 + 1) continue;
        const depth = walkableDepth({ x, y: z });
        if (depth > -0.3 || depth < -1.6 || r() > 0.25) continue;
        const roll = r();
        const name: ModelName =
          roll < 0.45
            ? 'grass_leafs'
            : roll < 0.8
              ? pick(['flower_yellowA', 'flower_redA', 'flower_purpleA'] as const, r)
              : pick(['rock_smallA', 'rock_smallC'] as const, r);
        put(name, {
          x,
          z,
          h: name.startsWith('rock') ? 0.4 : 0.6 + r() * 0.4,
          rot: r() * 6,
          wide: 1.3,
        });
      }
    }
    // Lily pads on the stream.
    for (let z = 4; z < H; z += 6) {
      put('lily_large', {
        x: x0 + 1.5 + r() * (x1 - x0 - 3),
        z: z + r() * 3,
        h: 0.12,
        rot: r() * 6,
        wide: 2.5,
      });
    }
    // Lanterns round the squares.
    for (const sq of CHASE_MAP.squares) {
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.6;
        const x = sq.x + Math.cos(a) * (sq.r + 1);
        const z = sq.y + Math.sin(a) * (sq.r + 1);
        if (walkableDepth({ x, y: z }) < -0.6) put('lantern', { x, z, h: 3.2 });
      }
    }
    // Things in the alleys (the server knows their exact size; models are fitted to it).
    for (const o of CHASE_MAP.obstacles) {
      if (o.kind === 'stall') {
        const name = pick(['stall-red', 'stall-green'] as const, r);
        put(name, {
          x: o.x,
          z: o.y,
          h: 3,
          rot: r() * 6,
          wide: (o.r * 2.2) / widthAt(models.get(name)!, 3),
        });
      } else if (o.kind === 'cart') {
        put('cart', { x: o.x, z: o.y, h: 1.8, rot: Math.PI / 2 });
      } else if (o.kind === 'pot') {
        put('pot_small', { x: o.x, z: o.y, h: 1.2, rot: r() * 6, wide: 1.2 });
      }
    }
    // A campfire and benches at the edge of the market square.
    const m = CHASE_MAP.spots.market;
    put('stall-bench', { x: m.x - 12.5, z: m.y + 2, h: 0.9 });
    put('campfire_logs', { x: m.x - 12.5, z: m.y - 2, h: 0.4, wide: 1.5 });
    for (const [name, list] of placed) placeModel(scene, models.get(name)!, list);
  }

  // Things in the alleys.
  for (const o of CHASE_MAP.obstacles) {
    if (models && o.kind !== 'well') continue; // drawn as models above
    const g = new THREE.Group();
    if (o.kind === 'stall') {
      const table = new THREE.Mesh(
        new THREE.BoxGeometry(o.r * 1.6, 0.9, o.r * 1.2),
        mat('#8d6238'),
      );
      table.position.y = 0.45;
      g.add(table);
      const cloth = new THREE.Mesh(
        new THREE.ConeGeometry(o.r * 1.4, 0.9, 4),
        mat(pick(['#e94f37', '#f5b700', '#2e86ab', '#7fb800'], r)),
      );
      cloth.position.y = 2.6;
      cloth.rotation.y = Math.PI / 4;
      g.add(cloth);
      for (let i = 0; i < 6; i++) {
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 6, 4),
          mat(pick(['#f5b700', '#e94f37', '#7fb800'], r)),
        );
        fruit.position.set((i - 2.5) * 0.4, 1.05, (i % 2) * 0.35 - 0.17);
        g.add(fruit);
      }
      for (const [px, pz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 4), mat('#5a3d22'));
        pole.position.set(px * o.r * 0.75, 1.15, pz * o.r * 0.55);
        g.add(pole);
      }
    } else if (o.kind === 'well') {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(o.r, o.r * 1.05, 1.1, 12, 1, true),
        mat('#8c8c94', { side: THREE.DoubleSide }),
      );
      ring.position.y = 0.55;
      g.add(ring);
      const w = new THREE.Mesh(new THREE.CircleGeometry(o.r * 0.95, 12), mat('#2b5d8a'));
      w.rotation.x = -Math.PI / 2;
      w.position.y = 0.35;
      g.add(w);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(o.r * 2.4, 0.2, 0.2), mat('#6b4423'));
      beam.position.y = 2.4;
      g.add(beam);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.4, 0.2), mat('#6b4423'));
        post.position.set(side * o.r * 1.1, 1.2, 0);
        g.add(post);
      }
    } else if (o.kind === 'cart') {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 1.6), mat('#8b5a2b'));
      bed.position.y = 0.9;
      g.add(bed);
      for (const side of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.12, 5, 10), mat('#3b2416'));
        wheel.position.set(0, 0.6, side * 0.9);
        g.add(wheel);
      }
      const load = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), mat('#f5b700'));
      load.position.set(0.3, 1.5, 0);
      g.add(load);
    } else {
      const pot = new THREE.Mesh(new THREE.SphereGeometry(o.r * 0.8, 8, 6), mat('#8a4b2a'));
      pot.position.y = o.r * 0.7;
      g.add(pot);
    }
    g.position.set(o.x, 0, o.y);
    scene.add(g);
  }

  // The big tree: SAFE. Huge, with a glowing ring and light, visible over the roofs.
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 9, 8), mat('#6b4423'));
  trunk.position.y = 4.5;
  tree.add(trunk);
  const greens = ['#2f6b3a', '#3c8247', '#2a5e33', '#45914f'];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(3.4 + r(), 0), mat(greens[i % 4]!));
    crown.position.set(Math.cos(a) * 3, 10 + r() * 2, Math.sin(a) * 3);
    tree.add(crown);
  }
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(4, 0), mat('#3c8247'));
  top.position.y = 13;
  tree.add(top);
  tree.position.set(CHASE_MAP.goal.x, 0, CHASE_MAP.goal.y);
  scene.add(tree);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(CHASE_MAP.goal.r + 0.8, CHASE_MAP.goal.r + 2.2, 32),
    new THREE.MeshBasicMaterial({
      color: '#fff3a0',
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(CHASE_MAP.goal.x, 0.06, CHASE_MAP.goal.y);
  scene.add(ring);
  const glow = new THREE.PointLight('#ffe680', 60, 40);
  glow.position.set(CHASE_MAP.goal.x, 8, CHASE_MAP.goal.y);
  scene.add(glow);
  // A tall beam of light so you can find it from anywhere.
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 2.5, 60, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#fff3a0',
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  beam.position.set(CHASE_MAP.goal.x, 30, CHASE_MAP.goal.y);
  scene.add(beam);

  // Hills all round, so the edge of the world isn't bare (one batch, one draw call).
  const hills = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6), mat('#ffffff'), 26);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const rad = 14 + r() * 10;
    const h = 10 + r() * 8;
    hills.setMatrixAt(
      i,
      new THREE.Matrix4().compose(
        new THREE.Vector3(
          W / 2 + Math.cos(a) * (W * 0.75),
          h / 2 - 1,
          H / 2 + Math.sin(a) * (H * 0.85),
        ),
        new THREE.Quaternion(),
        new THREE.Vector3(rad, h, rad),
      ),
    );
    hills.setColorAt(i, new THREE.Color(pick(['#7a5a7a', '#86627e', '#6e5070'], r)));
  }
  scene.add(hills);

  return { ring };
}
