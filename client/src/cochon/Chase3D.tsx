/**
 * The chase in 3D: a low-poly village at dusk, the road down the middle, and the big
 * tree at the end. Everything is built from simple shapes (no model files to download),
 * so real models can replace them later without changing the game.
 *
 * It only DRAWS: positions, flaps and the end come from the server. The camera sits
 * behind the local player looking down the road, so "up" always means "toward the tree".
 *
 * Map → 3D: map x = world X (along the road), map y = world Z (across it).
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  CHASE_MAP,
  appearanceColors,
  type CharacterAppearance,
  type ChaseEvent,
} from '@fgn/shared';
import { ChaseSmoother } from './chaseSample';
import type { ChaseFrame } from './useCochonTable';

interface Seat {
  userId: number;
  nickname: string;
  appearance: CharacterAppearance;
}

interface Props {
  frames: { current: ChaseFrame[] };
  /** My joystick direction (map space), for instant movement. */
  input: { current: { x: number; y: number } };
  seats: Seat[];
  runnerId: number;
  myId: number;
  events: { key: number; event: ChaseEvent }[];
}

const mat = (color: THREE.ColorRepresentation, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

/** A chunky low-poly cousin. Returns the group plus the parts we animate. */
function makePerson(appearance: CharacterAppearance, isRunner: boolean) {
  const c = appearanceColors(appearance);
  const g = new THREE.Group();
  const body = new THREE.Group(); // bobs and wobbles
  g.add(body);

  const skin = mat(c.skin);
  const outfit = mat(isRunner ? '#f6a6c1' : c.outfit);
  const accent = mat(c.accent);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 1.3, 7), outfit);
  torso.position.y = 1.55;
  body.add(torso);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.71, 0.71, 0.18, 7), accent);
  belt.position.y = 1.05;
  body.add(belt);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), skin);
  head.position.y = 2.6;
  body.add(head);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.58, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(c.hair),
  );
  hair.position.y = 2.68;
  body.add(hair);
  // Eyes, so you can tell which way they face.
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), mat('#1b1424'));
    eye.position.set(0.48, 2.68, side * 0.2);
    body.add(eye);
  }
  if (isRunner) {
    // Pig ears and a curly tail: the Cochon Tapé!
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 4), mat('#f28fb2'));
      ear.position.set(0, 3.15, side * 0.35);
      ear.rotation.x = side * 0.5;
      body.add(ear);
    }
    const tail = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.06, 5, 8, Math.PI * 1.6),
      mat('#f28fb2'),
    );
    tail.position.set(-0.72, 1.2, 0);
    tail.rotation.y = Math.PI / 2;
    body.add(tail);
  }

  const limb = (len: number, m: THREE.Material) => {
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, len, 0.28), m);
    mesh.position.y = -len / 2;
    pivot.add(mesh);
    return pivot;
  };
  const legs = [-1, 1].map((side) => {
    const leg = limb(1, mat('#3b2a1f'));
    leg.position.set(0, 0.95, side * 0.3);
    body.add(leg);
    return leg;
  });
  const arms = [-1, 1].map((side) => {
    const arm = limb(0.95, skin);
    arm.position.set(0, 2.1, side * 0.75);
    body.add(arm);
    return arm;
  });

  // Chasers carry a floppy banana leaf in their right hand.
  let leaf: THREE.Object3D | null = null;
  if (!isRunner) {
    const leafShape = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 1.6, 1, 3),
      mat('#4caf50', { side: THREE.DoubleSide }),
    );
    leafShape.position.set(0, -1.6, 0);
    arms[1]!.add(leafShape);
    leaf = leafShape;
  }

  // Soft shadow blob.
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.8, 12),
    new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);

  return { g, body, legs, arms, leaf, phase: Math.random() * 10, flapUntil: 0, wobbleUntil: 0 };
}

function makeTree(scale = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4 * scale, 0.6 * scale, 3 * scale, 6),
    mat('#6b4423'),
  );
  trunk.position.y = 1.5 * scale;
  g.add(trunk);
  const greens = ['#2f6b3a', '#3c8247', '#2a5e33'];
  for (let i = 0; i < 3; i++) {
    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry((1.8 - i * 0.3) * scale, 0),
      mat(greens[i]!),
    );
    crown.position.set((i - 1) * 0.6 * scale, (3.4 + i * 0.9) * scale, (i % 2) * 0.5 * scale);
    g.add(crown);
  }
  return g;
}

function makeHut() {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 3, 9), mat('#c9a36b'));
  wall.position.y = 1.5;
  g.add(wall);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 3.2, 9), mat('#8a5a2b'));
  roof.position.y = 4.4;
  g.add(roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.8, 1.2), mat('#4a2f17'));
  door.position.set(3.3, 0.9, 0);
  g.add(door);
  return g;
}

function makeStall() {
  const g = new THREE.Group();
  const table = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 2.4), mat('#8d6238'));
  table.position.y = 0.45;
  g.add(table);
  const colors = ['#e94f37', '#f5b700', '#2e86ab', '#7fb800'];
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(2.8, 1, 4),
    mat(colors[Math.floor(Math.random() * colors.length)]!),
  );
  canopy.position.y = 2.8;
  canopy.rotation.y = Math.PI / 4;
  g.add(canopy);
  for (const [x, z] of [
    [-1.4, -1],
    [1.4, -1],
    [-1.4, 1],
    [1.4, 1],
  ] as const) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 4), mat('#5a3d22'));
    pole.position.set(x, 1.2, z);
    g.add(pole);
  }
  // A few fruits on the table.
  for (let i = 0; i < 5; i++) {
    const fruit = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 6, 4),
      mat(i % 2 ? '#f5b700' : '#e94f37'),
    );
    fruit.position.set(-1.1 + i * 0.55, 1.05, (i % 2) * 0.4 - 0.2);
    g.add(fruit);
  }
  return g;
}

function makeWell() {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.4, 1.2, 10, 1, true),
    mat('#8c8c94', { side: THREE.DoubleSide }),
  );
  ring.position.y = 0.6;
  g.add(ring);
  const water = new THREE.Mesh(new THREE.CircleGeometry(2.1, 10), mat('#2b5d8a'));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.4;
  g.add(water);
  return g;
}

function makeAnimal(kind: 'chicken' | 'goat') {
  const g = new THREE.Group();
  if (kind === 'chicken') {
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), mat('#f4f1e8'));
    body.position.y = 0.6;
    g.add(body);
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), mat('#f4f1e8'));
    head.position.set(0.45, 1.05, 0);
    g.add(head);
    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.06), mat('#d62828'));
    comb.position.set(0.45, 1.35, 0);
    g.add(comb);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 4), mat('#f5a623'));
    beak.position.set(0.75, 1.05, 0);
    beak.rotation.z = -Math.PI / 2;
    g.add(beak);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 0.6), mat('#8b6f4e'));
    body.position.y = 1;
    g.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.4), mat('#8b6f4e'));
    head.position.set(0.85, 1.4, 0);
    g.add(head);
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.35, 4), mat('#e8dcc4'));
      horn.position.set(0.8, 1.75, side * 0.12);
      g.add(horn);
    }
    for (const [x, z] of [
      [-0.5, -0.2],
      [0.5, -0.2],
      [-0.5, 0.2],
      [0.5, 0.2],
    ] as const) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.7, 0.15), mat('#5b4632'));
      leg.position.set(x, 0.35, z);
      g.add(leg);
    }
  }
  return g;
}

export function Chase3D({ frames, input, seats, runnerId, myId, events }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const eventsRef = useRef(events);
  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2 });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f0a35e');
    scene.fog = new THREE.Fog('#e8946a', 40, 110);
    scene.add(new THREE.HemisphereLight('#ffe2b8', '#5a3b4a', 1.4));
    const sun = new THREE.DirectionalLight('#ffd08a', 1.6);
    sun.position.set(-30, 40, -20);
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 200);
    const smoother = new ChaseSmoother(myId, input);

    // Ground, road and the edge of the village.
    const L = CHASE_MAP.length;
    const W = CHASE_MAP.width;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(L + 80, W + 80), mat('#a8743f'));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(L / 2, 0, W / 2);
    scene.add(ground);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(L, 14), mat('#c89a63'));
    road.rotation.x = -Math.PI / 2;
    road.position.set(L / 2, 0.01, W / 2);
    scene.add(road);
    // Grass tufts and a fence around the edge, so the map's limits are visible.
    const fenceMat = mat('#6d4a2a');
    for (let x = 0; x <= L; x += 3) {
      for (const z of [0, W]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.2, 0.25), fenceMat);
        post.position.set(x, 0.6, z);
        scene.add(post);
      }
    }
    for (const x of [0, L]) {
      for (let z = 0; z <= W; z += 3) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.2, 0.25), fenceMat);
        post.position.set(x, 0.6, z);
        scene.add(post);
      }
    }
    for (let i = 0; i < 70; i++) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 4), mat('#6f8f3a'));
      const z = Math.random() < 0.5 ? Math.random() * 13 : W - Math.random() * 13;
      tuft.position.set(Math.random() * L, 0.35, z);
      scene.add(tuft);
    }
    // Background hills.
    for (let i = 0; i < 8; i++) {
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(18 + Math.random() * 10, 14, 6),
        mat('#7a5a7a'),
      );
      hill.position.set(L + 30 + Math.random() * 20, 5, i * 9 - 10);
      scene.add(hill);
    }

    for (const o of CHASE_MAP.obstacles) {
      const obj =
        o.kind === 'hut'
          ? makeHut()
          : o.kind === 'stall'
            ? makeStall()
            : o.kind === 'well'
              ? makeWell()
              : makeTree();
      obj.position.set(o.x, 0, o.y);
      obj.scale.setScalar(o.kind === 'hut' ? o.r / 3.4 : o.kind === 'stall' ? o.r / 2 : 1);
      if (o.kind === 'hut') obj.rotation.y = Math.atan2(W / 2 - o.y, 0) - Math.PI / 2;
      scene.add(obj);
    }

    // The big tree: SAFE. A glowing ring and a light so you can see it from far away.
    const goal = makeTree(2.1);
    goal.position.set(CHASE_MAP.goal.x, 0, CHASE_MAP.goal.y);
    scene.add(goal);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(CHASE_MAP.goal.r + 0.8, CHASE_MAP.goal.r + 2, 32),
      new THREE.MeshBasicMaterial({
        color: '#fff3a0',
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(CHASE_MAP.goal.x, 0.05, CHASE_MAP.goal.y);
    scene.add(ring);
    const glow = new THREE.PointLight('#ffe680', 40, 30);
    glow.position.set(CHASE_MAP.goal.x, 6, CHASE_MAP.goal.y);
    scene.add(glow);

    const animals = CHASE_MAP.animals.map((a) => {
      const m = makeAnimal(a.kind);
      scene.add(m);
      return m;
    });

    const people = new Map<number, ReturnType<typeof makePerson>>();
    for (const s of seats) {
      const p = makePerson(s.appearance, s.userId === runnerId);
      p.g.position.set(-50, 0, 0);
      scene.add(p.g);
      people.set(s.userId, p);
    }

    // Dust puffs under running feet; a sparkle trail when boosting.
    const dustGeo = new THREE.IcosahedronGeometry(0.3, 0);
    const puffs: { mesh: THREE.Mesh; born: number; vy: number }[] = [];
    const puff = (x: number, z: number, color: string, now: number) => {
      const mesh = new THREE.Mesh(
        dustGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7 }),
      );
      mesh.position.set(x + (Math.random() - 0.5) * 0.6, 0.3, z + (Math.random() - 0.5) * 0.6);
      scene.add(mesh);
      puffs.push({ mesh, born: now, vy: 0.6 + Math.random() * 0.6 });
    };

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const camPos = new THREE.Vector3(-10, 8, W / 2);
    const camLook = new THREE.Vector3(0, 1, W / 2);
    let seenEvent = 0;
    let lastPuff = 0;
    let frame = 0;
    let last = performance.now();

    const draw = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const sample = smoother.sample(frames.current, now);

      // New events: flaps swing the leaf, hits and stumbles wobble the victim.
      for (const { key, event } of eventsRef.current) {
        if (key <= seenEvent) continue;
        seenEvent = key;
        if (event.type === 'bonk' || event.type === 'whiff') {
          const chaser = people.get(event.by);
          if (chaser) chaser.flapUntil = now + 350;
          if (event.type === 'bonk') {
            const runner = people.get(runnerId);
            if (runner) runner.wobbleUntil = now + 650;
          }
        } else if (event.type === 'stumble') {
          const p = people.get(event.playerId);
          if (p) p.wobbleUntil = now + 600;
        }
      }

      if (sample) {
        sample.animals.forEach((a, i) => {
          const m = animals[i]!;
          m.position.set(a.x, Math.abs(Math.sin(now / 120 + i)) * 0.15, a.y);
          m.rotation.y = -a.heading;
        });
        const boosting = new Set(sample.snap.boosting);
        for (const [id, pose] of sample.poses) {
          const p = people.get(id);
          if (!p) continue;
          p.g.position.set(pose.x, 0, pose.y);
          p.g.rotation.y = -pose.heading;
          const running = pose.speed > 1;
          p.phase += dt * (running ? 6 + pose.speed * 0.5 : 0);
          const swing = running ? Math.sin(p.phase) * 0.9 : 0;
          p.legs[0]!.rotation.z = swing;
          p.legs[1]!.rotation.z = -swing;
          p.arms[0]!.rotation.z = -swing * 0.8;
          p.arms[1]!.rotation.z = swing * 0.8;
          p.body.position.y = running
            ? Math.abs(Math.sin(p.phase)) * 0.18
            : Math.sin(now / 400) * 0.03;
          p.body.rotation.z = running ? -0.15 : 0; // lean into the run
          if (now < p.flapUntil) {
            // Overhead swing with the leaf.
            const k = 1 - (p.flapUntil - now) / 350;
            p.arms[1]!.rotation.z = -2.6 + k * 3.4;
            p.arms[1]!.rotation.x = 0.4;
          } else {
            p.arms[1]!.rotation.x = 0;
          }
          if (p.leaf) p.leaf.rotation.x = Math.sin(now / 90) * 0.25; // floppy
          p.body.rotation.x = now < p.wobbleUntil ? Math.sin(now / 40) * 0.35 : 0;
          if (running && now - lastPuff > 70) {
            puff(pose.x, pose.y, boosting.has(id) ? '#fff3a0' : '#d8b48a', now);
          }
        }
        if (now - lastPuff > 70) lastPuff = now;

        // Camera: behind and above me (or the runner if I'm only watching), looking
        // down the road toward the tree.
        const me = sample.poses.get(myId) ?? sample.poses.get(runnerId);
        if (me) {
          const target = new THREE.Vector3(me.x - 11, 7.5, me.y * 0.7 + (W / 2) * 0.3);
          camPos.lerp(target, Math.min(1, dt * 4));
          camLook.lerp(new THREE.Vector3(me.x + 8, 1.5, me.y), Math.min(1, dt * 5));
        }
      }
      camera.position.copy(camPos);
      camera.lookAt(camLook);

      ring.rotation.z += dt * 0.8;
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(now / 250) * 0.3;
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i]!;
        const age = (now - p.born) / 600;
        p.mesh.position.y += p.vy * dt;
        p.mesh.scale.setScalar(1 + age * 1.5);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - age);
        if (age >= 1) {
          scene.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
          puffs.splice(i, 1);
        }
      }

      renderer.render(scene, camera);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material as THREE.Material | THREE.Material[];
          (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [frames, input, seats, runnerId, myId]);

  return <div ref={hostRef} className="chase-3d" />;
}
