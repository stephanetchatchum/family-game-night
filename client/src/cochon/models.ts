/**
 * The chase's 3D models (Kenney Nature Kit and Fantasy Town Kit, CC0; see CREDITS.md).
 * They're only downloaded when a chase starts (about 0.5 MB, cached after that).
 * If they can't load (slow or no connection) the village falls back to plain shapes.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const MODEL_NAMES = [
  'tree_palmTall',
  'tree_palmBend',
  'tree_palmDetailedShort',
  'tree_palmDetailedTall',
  'tree_fat',
  'tree_default',
  'plant_bushLarge',
  'plant_bush',
  'plant_bushDetailed',
  'grass_large',
  'grass_leafs',
  'flower_yellowA',
  'flower_redA',
  'flower_purpleA',
  'rock_largeA',
  'rock_smallA',
  'rock_smallC',
  'pot_large',
  'pot_small',
  'log_stack',
  'campfire_logs',
  'crops_cornStageD',
  'stump_round',
  'fence_simple',
  'lily_large',
  'stall-red',
  'stall-green',
  'stall',
  'stall-bench',
  'cart',
  'lantern',
] as const;
export type ModelName = (typeof MODEL_NAMES)[number];
export type Models = Map<ModelName, THREE.Object3D>;

let cache: Promise<Models | null> | null = null;

/** Load every model once (all or nothing), giving up after `timeoutMs`. */
export function loadModels(timeoutMs = 8000): Promise<Models | null> {
  cache ??= (async () => {
    const loader = new GLTFLoader();
    const base = `${import.meta.env.BASE_URL}art/chase/models/`;
    try {
      const loaded = await Promise.race([
        Promise.all(
          MODEL_NAMES.map(
            async (name) => [name, (await loader.loadAsync(`${base}${name}.glb`)).scene] as const,
          ),
        ),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), timeoutMs),
        ),
      ]);
      return new Map(loaded);
    } catch {
      cache = null; // try again next chase
      return null;
    }
  })();
  return cache;
}

export interface Placement {
  x: number;
  z: number;
  /** Height to scale the model to (world units). */
  h: number;
  rot?: number;
  /** Stretch sideways (1 = keep proportions). */
  wide?: number;
}

/**
 * Many copies of one model with a single draw call per part (InstancedMesh), each
 * scaled so its height is `h`, standing on the ground.
 */
export function placeModel(scene: THREE.Scene, model: THREE.Object3D, placements: Placement[]) {
  if (!placements.length) return;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const toOrigin = new THREE.Matrix4().makeTranslation(-centre.x, -box.min.y, -centre.z);
  const parts: THREE.Mesh[] = [];
  model.traverse((o) => {
    if (o instanceof THREE.Mesh) parts.push(o);
  });
  const up = new THREE.Vector3(0, 1, 0);
  const matrices = placements.map((p) => {
    const s = p.h / Math.max(0.001, size.y);
    return new THREE.Matrix4()
      .compose(
        new THREE.Vector3(p.x, 0, p.z),
        new THREE.Quaternion().setFromAxisAngle(up, p.rot ?? 0),
        new THREE.Vector3(s * (p.wide ?? 1), s, s * (p.wide ?? 1)),
      )
      .multiply(toOrigin);
  });
  // One mesh per model part for the whole village: these models are small, so fewer
  // draw calls beat skipping the ones out of view.
  for (const part of parts) {
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m.clone().multiply(part.matrixWorld)));
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}

/** How wide a model is when scaled to height h (for fitting stalls to their spot). */
export function widthAt(model: THREE.Object3D, h: number): number {
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  return (Math.max(size.x, size.z) * h) / Math.max(0.001, size.y);
}
