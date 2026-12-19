/**
 * The chase in 3D: the cousins, animals, dust and camera. The village itself is built in
 * village3d.ts. Everything is simple shapes (no model files to download), so real
 * models can replace them later without changing the game.
 *
 * It only DRAWS: positions, flaps and the end come from the server. The camera sits
 * behind you and turns as you turn, like most 3D games.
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
import { loadModels } from './models';
import { buildVillage } from './village3d';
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
  /** Written every frame: which way the camera faces (map radians). */
  yawRef: { current: number | null };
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

export function Chase3D({ frames, input, yawRef, seats, runnerId, myId, events }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const eventsRef = useRef(events);
  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // Phones (touch screens) draw at normal resolution without smoothing edges: far less
    // work for small graphics chips, and on a small screen you can hardly tell.
    const phone = window.matchMedia('(pointer: coarse)').matches;
    const renderer = new THREE.WebGLRenderer({
      antialias: !phone,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1 : 1.25));
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 100);
    const smoother = new ChaseSmoother(myId, input);
    // The village appears once its models have loaded (plain shapes if they can't).
    let ring: THREE.Mesh | null = null;
    let disposed = false;
    void loadModels().then((models) => {
      if (!disposed) ring = buildVillage(scene, models).ring;
    });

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

    // Camera: behind me, swinging round as I turn. "Forward" on the joystick = where
    // the camera looks (ChaseView reads the yaw to turn the joystick into a direction).
    let yaw = -Math.PI / 2; // facing up the first alley
    const start = CHASE_MAP.start;
    const camPos = new THREE.Vector3(start.x, 7, start.y + 10);
    const camLook = new THREE.Vector3(start.x, 1.5, start.y - 6);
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

        // Camera: behind me (or the runner if I'm only watching).
        const meId = sample.poses.has(myId) ? myId : runnerId;
        const me = sample.poses.get(meId);
        if (me) {
          if (me.speed > 1.5) {
            let d = me.heading - yaw;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            yaw += d * Math.min(1, dt * 2.6);
          }
          yawRef.current = yaw;
          const fx = Math.cos(yaw);
          const fz = Math.sin(yaw);
          camPos.lerp(
            new THREE.Vector3(me.x - fx * 9.5, 6.5, me.y - fz * 9.5),
            Math.min(1, dt * 5),
          );
          camLook.lerp(new THREE.Vector3(me.x + fx * 6, 1.6, me.y + fz * 6), Math.min(1, dt * 6));
        }
      }
      camera.position.copy(camPos);
      camera.lookAt(camLook);

      if (ring) {
        ring.rotation.z += dt * 0.8;
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(now / 250) * 0.3;
      }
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

      const renderStart = performance.now();
      renderer.render(scene, camera);
      if (import.meta.env.DEV) {
        // Local development only: numbers for tuning speed (window.__chaseStats).
        (window as unknown as { __chaseStats?: unknown }).__chaseStats = {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          renderMs: performance.now() - renderStart,
          frameMs: performance.now() - now,
          objects: scene.children.length,
        };
        (window as unknown as { __chaseScene?: unknown }).__chaseScene = scene;
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      disposed = true;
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
  }, [frames, input, yawRef, seats, runnerId, myId]);

  return <div ref={hostRef} className="chase-3d" />;
}
