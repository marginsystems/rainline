import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { sandStartAt, shoreAt, type World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { sandSurfaceHeight } from './kelp-wrack.ts';

export const DRIFTWOOD = {
  url: 'models/scenery/driftwood.glb',
  shadowUrl: 'models/scenery/driftwood-shadow.png',
  seed: 1613,
  spacing: [18, 95],
  fromShore: [6.5, 24],
  highShare: 0.15,
  highFromShore: [24, 50],
  clusterShare: 0.3,
  clusterReach: 3.5,
  clusterCount: [1, 4],
  variants: 3,
  weights: [0.3, 0.4, 0.3],
  reach: [1.9, 1.3, 1.0],
  alongShore: 0.55,
  scale: [0.85, 1.4],
  sink: [0.01, 0.05],
  verge: 4,
  roadMargin: 3,
  blockMargin: 2,
  shadowSize: [6, 3],
  shadowLift: 0.02,
  shadowOpacity: 0.65,
  bleach: 1.4,
} as const;

export interface DriftwoodPiece {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  readonly variant: number;
}

function pickVariant(roll: number): number {
  let total = 0;
  for (let index = 0; index < DRIFTWOOD.weights.length; index++) {
    total += DRIFTWOOD.weights[index] ?? 0;
    if (roll < total) return index;
  }
  return DRIFTWOOD.variants - 1;
}

function clear(world: World, x: number, z: number, reach: number): boolean {
  if (z > shoreAt(world.map, x) - DRIFTWOOD.fromShore[0] - reach || z < sandStartAt(world, x) + DRIFTWOOD.verge + reach) return false;
  if (onAnyRoad(world.index, x, z, DRIFTWOOD.roadMargin + reach)) return false;
  const margin = DRIFTWOOD.blockMargin + reach;
  return !world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin);
}

export function planDriftwood(world: World): DriftwoodPiece[] {
  const random = seededRandom(world.map.seed + DRIFTWOOD.seed);
  const { minX, maxX } = world.map.bounds;
  const pieces: DriftwoodPiece[] = [];
  const place = (x: number, z: number): void => {
    const variant = pickVariant(random());
    const scale = between(random, ...DRIFTWOOD.scale);
    const reach = (DRIFTWOOD.reach[variant] ?? 1) * scale;
    if (!clear(world, x, z, reach)) return;
    if (pieces.some((other) => Math.hypot(other.x - x, other.z - z) < reach + (DRIFTWOOD.reach[other.variant] ?? 1) * other.scale)) return;
    const parallel = random() < DRIFTWOOD.alongShore;
    const yaw = parallel ? between(random, -0.45, 0.45) + (random() < 0.5 ? 0 : Math.PI) : random() * Math.PI * 2;
    pieces.push({ x, z, y: sandSurfaceHeight(world, x, z) - between(random, ...DRIFTWOOD.sink) * scale, yaw, scale, variant });
  };
  for (let x = minX + between(random, ...DRIFTWOOD.spacing); x < maxX; x += between(random, ...DRIFTWOOD.spacing)) {
    const high = random() < DRIFTWOOD.highShare;
    const [near, far] = high ? DRIFTWOOD.highFromShore : DRIFTWOOD.fromShore;
    const z = shoreAt(world.map, x) - between(random, near, far);
    place(x, z);
    if (random() < DRIFTWOOD.clusterShare) {
      const [minCount, maxCount] = DRIFTWOOD.clusterCount;
      const count = minCount + Math.floor(random() * (maxCount - minCount));
      for (let i = 0; i < count; i++) {
        const angle = random() * Math.PI * 2, distance = between(random, 1, DRIFTWOOD.clusterReach);
        place(x + Math.cos(angle) * distance, z + Math.sin(angle) * distance);
      }
    }
  }
  return pieces;
}

export function driftwoodMatrix(piece: DriftwoodPiece, lift: number = 0, size: THREE.Vector3 = new THREE.Vector3(1, 1, 1), target: THREE.Matrix4 = new THREE.Matrix4()): THREE.Matrix4 {
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), piece.yaw);
  return target.compose(new THREE.Vector3(piece.x, piece.y + lift, piece.z), spin, size.multiplyScalar(piece.scale));
}

export function shadowStripGeometry(variant: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, (variant + uv.getY(i)) / DRIFTWOOD.variants);
  return geometry;
}

export function buildDriftwood(world: World): { group: THREE.Group; overlays: THREE.Object3D[]; dispose(): void } {
  const pieces = planDriftwood(world);
  const group = new THREE.Group();
  group.name = 'Beach driftwood';
  const overlays: THREE.Object3D[] = [];
  if (!pieces.length) return { group, overlays, dispose() {} };
  let disposed = false;
  const batches: THREE.InstancedMesh[] = [];
  const matrix = new THREE.Matrix4();
  const byVariant = Array.from({ length: DRIFTWOOD.variants }, (_, variant) => pieces.filter((piece) => piece.variant === variant));
  const shadowTexture = new THREE.TextureLoader().load(DRIFTWOOD.shadowUrl);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000, map: shadowTexture, transparent: true,
    opacity: DRIFTWOOD.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const [shadowLong, shadowShort] = DRIFTWOOD.shadowSize;
  byVariant.forEach((members, variant) => {
    if (!members.length) return;
    const shadows = new THREE.InstancedMesh(shadowStripGeometry(variant), shadowMaterial, members.length);
    members.forEach((piece, index) => shadows.setMatrixAt(index, driftwoodMatrix(piece, -piece.y + sandSurfaceHeight(world, piece.x, piece.z) + DRIFTWOOD.shadowLift, new THREE.Vector3(shadowLong, 1, shadowShort), matrix)));
    shadows.computeBoundingSphere();
    shadows.layers.set(UNREFLECTED_LAYER);
    group.add(shadows);
    overlays.push(shadows);
  });
  void new GLTFLoader().loadAsync(DRIFTWOOD.url).then(({ scene }) => {
    if (disposed) return;
    scene.updateMatrixWorld(true);
    const placed = new THREE.Matrix4();
    const bleached = new Set<THREE.Material>();
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const variant = Number(/(\d+)$/.exec(part.name)?.[1] ?? '-1');
      const members = byVariant[variant];
      if (!members?.length) return;
      const material = part.material;
      if (material instanceof THREE.MeshStandardMaterial && !bleached.has(material)) {
        material.color.multiplyScalar(DRIFTWOOD.bleach);
        bleached.add(material);
      }
      const batch = new THREE.InstancedMesh(part.geometry, material, members.length);
      members.forEach((piece, index) => batch.setMatrixAt(index, placed.multiplyMatrices(driftwoodMatrix(piece, 0, new THREE.Vector3(1, 1, 1), matrix), part.matrixWorld)));
      batch.computeBoundingSphere();
      batch.castShadow = true;
      batch.receiveShadow = true;
      batches.push(batch);
      group.add(batch);
    });
  }).catch((error: unknown) => console.warn('Could not load driftwood.', error));
  return {
    group, overlays,
    dispose() {
      disposed = true;
      for (const overlay of overlays) {
        if (!(overlay instanceof THREE.InstancedMesh)) continue;
        overlay.geometry.dispose();
        overlay.dispose();
      }
      shadowMaterial.dispose();
      shadowTexture.dispose();
      for (const batch of batches) {
        batch.geometry.dispose();
        batch.dispose();
        for (const material of [batch.material].flat()) {
          for (const texture of Object.values(material).filter((value): value is THREE.Texture => value instanceof THREE.Texture)) texture.dispose();
          material.dispose();
        }
      }
    },
  };
}
