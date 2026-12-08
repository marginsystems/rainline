import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { sandStartAt, shoreAt, type World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { sandSurfaceHeight } from './kelp-wrack.ts';

export const LIFEGUARD_TOWERS = {
  url: 'models/scenery/lifeguard-tower.glb',
  shadowUrl: 'models/scenery/lifeguard-tower-shadow.png',
  seed: 1213,
  spacing: 330,
  jitter: 70,
  edgeMargin: 120,
  minBeach: 50,
  fromShore: [0.42, 25, 44],
  yawJitter: 0.22,
  sink: 0.06,
  footprint: [-1.6, 7.3, -1.7, 1.7],
  roadMargin: 8,
  blockMargin: 6,
  sandMargin: 2,
  shoreMargin: 8,
  shadowReach: 18,
  shadowOffset: 1.3,
  shadowLift: 0.03,
  shadowOpacity: 0.85,
} as const;

export interface LifeguardTower {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

function clear(world: World, x: number, z: number, yaw: number): boolean {
  const [minAlong, maxAlong, minAcross, maxAcross] = LIFEGUARD_TOWERS.footprint;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (const along of [minAlong, 0, maxAlong]) {
    for (const across of [minAcross, maxAcross]) {
      const px = x + along * cos + across * sin, pz = z - along * sin + across * cos;
      if (onAnyRoad(world.index, px, pz, LIFEGUARD_TOWERS.roadMargin)) return false;
      const margin = LIFEGUARD_TOWERS.blockMargin;
      if (world.blocks.some((block) => px > block.minX - margin && px < block.maxX + margin && pz > block.minZ - margin && pz < block.maxZ + margin)) return false;
      if (pz < sandStartAt(world, px) + LIFEGUARD_TOWERS.sandMargin || pz > shoreAt(world.map, px) - LIFEGUARD_TOWERS.shoreMargin) return false;
    }
  }
  return true;
}

export function planLifeguardTowers(world: World): LifeguardTower[] {
  const random = seededRandom(world.map.seed + LIFEGUARD_TOWERS.seed);
  const { minX, maxX } = world.map.bounds;
  const towers: LifeguardTower[] = [];
  const [share, nearest, farthest] = LIFEGUARD_TOWERS.fromShore;
  for (let station = minX + LIFEGUARD_TOWERS.edgeMargin; station < maxX - LIFEGUARD_TOWERS.edgeMargin; station += LIFEGUARD_TOWERS.spacing) {
    const x = station + between(random, -LIFEGUARD_TOWERS.jitter, LIFEGUARD_TOWERS.jitter);
    const shore = shoreAt(world.map, x), verge = sandStartAt(world, x);
    const yaw = between(random, -LIFEGUARD_TOWERS.yawJitter, LIFEGUARD_TOWERS.yawJitter);
    if (shore - verge < LIFEGUARD_TOWERS.minBeach) continue;
    const z = shore - THREE.MathUtils.clamp((shore - verge) * share, nearest, farthest);
    if (!clear(world, x, z, yaw)) continue;
    towers.push({ x, y: sandSurfaceHeight(world, x, z) - LIFEGUARD_TOWERS.sink, z, yaw });
  }
  return towers;
}

export function towerMatrix(tower: LifeguardTower, target: THREE.Matrix4 = new THREE.Matrix4()): THREE.Matrix4 {
  const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), tower.yaw);
  return target.compose(new THREE.Vector3(tower.x, tower.y, tower.z), rotation, new THREE.Vector3(1, 1, 1));
}

export function shadowMatrix(world: World, tower: LifeguardTower, target: THREE.Matrix4 = new THREE.Matrix4()): THREE.Matrix4 {
  const offset = LIFEGUARD_TOWERS.shadowOffset;
  const x = tower.x + Math.cos(tower.yaw) * offset, z = tower.z - Math.sin(tower.yaw) * offset;
  const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), tower.yaw);
  const reach = LIFEGUARD_TOWERS.shadowReach;
  return target.compose(new THREE.Vector3(x, sandSurfaceHeight(world, x, z) + LIFEGUARD_TOWERS.shadowLift, z), rotation, new THREE.Vector3(reach, 1, reach));
}

export function buildLifeguardTowers(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const towers = planLifeguardTowers(world);
  const group = new THREE.Group();
  group.name = 'Zuma lifeguard towers';
  if (!towers.length) return { group, overlays: [] };
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadows = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(LIFEGUARD_TOWERS.shadowUrl), transparent: true,
    opacity: LIFEGUARD_TOWERS.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }), towers.length);
  const matrix = new THREE.Matrix4();
  towers.forEach((tower, index) => shadows.setMatrixAt(index, shadowMatrix(world, tower, matrix)));
  shadows.computeBoundingSphere();
  shadows.layers.set(UNREFLECTED_LAYER);
  group.add(shadows);
  void new GLTFLoader().loadAsync(LIFEGUARD_TOWERS.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const placed = new THREE.Matrix4();
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const batch = new THREE.InstancedMesh(part.geometry, part.material, towers.length);
      towers.forEach((tower, index) => batch.setMatrixAt(index, placed.multiplyMatrices(towerMatrix(tower, matrix), part.matrixWorld)));
      batch.computeBoundingSphere();
      batch.castShadow = true;
      batch.receiveShadow = true;
      batch.layers.set(UNREFLECTED_LAYER);
      group.add(batch);
    });
  }).catch((error: unknown) => console.warn('Could not load lifeguard towers.', error));
  return { group, overlays: [shadows] };
}
