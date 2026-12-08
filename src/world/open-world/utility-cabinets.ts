import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { indexRoads, onAnyRoad, roadIndexAt, roadSample, type Road } from '../../../sim/world/roads.ts';
import { TOWN, townCrossings } from '../../../sim/world/town.ts';
import { groundHeight, type World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { streetProps } from './street-props.ts';
import { garageApronDistance, STREET_EDGE } from './town-curbs.ts';

export type CabinetKind = 'transformer' | 'controller' | 'pedestal';

export const UTILITY_CABINETS = {
  url: 'models/scenery/utility-cabinets.glb',
  shadowUrl: 'models/scenery/utility-cabinet-shadow.png',
  seed: 0xcab,
  variants: 3,
  kinds: {
    transformer: { variant: 0, fromCurb: TOWN.sidewalkWidth + 1, spacing: [140, 260], reach: 1 },
    controller: { variant: 1, fromCurb: TOWN.sidewalkWidth - 0.65, spacing: [0, 0], reach: 0.7 },
    pedestal: { variant: 2, fromCurb: TOWN.sidewalkWidth + 0.45, spacing: [90, 170], reach: 0.3 },
  },
  controllerAlong: 11,
  junctionClearance: 8,
  crossingClearance: 8,
  drivewayClearance: 2.5,
  lampClearance: 1.6,
  hydrantClearance: 2,
  blockMargin: 1,
  minSpacing: 6,
  yawJitter: 0.03,
  sink: 0.03,
  shadowReach: 3.2,
  shadowLift: 0.006,
  shadowOpacity: 0.75,
  chunkMetres: 200,
} as const;

export interface Cabinet {
  readonly kind: CabinetKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

interface Placer {
  readonly world: World;
  readonly random: () => number;
  readonly hydrants: readonly { x: number; z: number }[];
  readonly placed: Cabinet[];
}

function clear(placer: Placer, others: ReturnType<typeof indexRoads>, kind: CabinetKind, x: number, z: number): boolean {
  const { world, hydrants, placed } = placer;
  const cabinets = UTILITY_CABINETS;
  const reach = cabinets.kinds[kind].reach;
  if (onAnyRoad(others, x, z, cabinets.junctionClearance)) return false;
  if (kind !== 'controller' && townCrossings(world).some((crossing) => Math.hypot(crossing.x - x, crossing.z - z) < cabinets.crossingClearance + reach)) return false;
  if (world.garages.some((garage) => garageApronDistance(garage, x, z) < cabinets.drivewayClearance + reach)) return false;
  if (world.lampPosts.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < cabinets.lampClearance + reach)) return false;
  if (hydrants.some((hydrant) => Math.hypot(hydrant.x - x, hydrant.z - z) < cabinets.hydrantClearance + reach)) return false;
  if (placed.some((other) => Math.hypot(other.x - x, other.z - z) < cabinets.minSpacing)) return false;
  const margin = cabinets.blockMargin + reach;
  return !world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin);
}

function cabinetAt(placer: Placer, road: Road, s: number, side: number, kind: CabinetKind): Cabinet {
  const sample = roadSample(road, roadIndexAt(road, s));
  const lateral = side * (road.halfWidth + UTILITY_CABINETS.kinds[kind].fromCurb);
  const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
  const onWalk = kind === 'controller';
  const y = (onWalk ? TOWN.curbHeight - STREET_EDGE.backfall : groundHeight(placer.world, x, z) + STREET_EDGE.gradeY) - UTILITY_CABINETS.sink;
  const jitter = between(placer.random, -UTILITY_CABINETS.yawJitter, UTILITY_CABINETS.yawJitter);
  return { kind, x, y, z, yaw: Math.atan2(-side * sample.nx, -side * sample.nz) + jitter };
}

function verge(placer: Placer, road: Road, kind: 'transformer' | 'pedestal'): void {
  const [near, far] = UTILITY_CABINETS.kinds[kind].spacing;
  const others = indexRoads(placer.world.roads.filter((other) => other !== road));
  for (let s = between(placer.random, near, far) / 2; s < road.length; s += between(placer.random, near, far)) {
    const cabinet = cabinetAt(placer, road, s, placer.random() < 0.5 ? -1 : 1, kind);
    if (clear(placer, others, kind, cabinet.x, cabinet.z)) placer.placed.push(cabinet);
  }
}

export function planUtilityCabinets(world: World): Cabinet[] {
  const placer: Placer = {
    world, random: seededRandom(world.map.seed ^ UTILITY_CABINETS.seed),
    hydrants: streetProps(world).filter((spot) => spot.model === 'hydrant'), placed: [],
  };
  for (const crossing of townCrossings(world)) {
    if (crossing.road.kind !== 'street') continue;
    const others = indexRoads(world.roads.filter((other) => other !== crossing.road));
    const options = [-1, 1].flatMap((side) => [1, -1].map((ahead) => cabinetAt(placer, crossing.road, crossing.s + ahead * UTILITY_CABINETS.controllerAlong, side, 'controller')));
    const chosen = options.find((cabinet) => clear(placer, others, 'controller', cabinet.x, cabinet.z));
    if (chosen) placer.placed.push(chosen);
  }
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    verge(placer, road, 'transformer');
    verge(placer, road, 'pedestal');
  }
  return placer.placed;
}

export function cabinetShadowGeometry(variant: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (variant + uv.getX(i)) / UTILITY_CABINETS.variants);
  return geometry;
}

export function chunkCabinets(cabinets: readonly Cabinet[]): Cabinet[][] {
  const cells = new Map<string, Cabinet[]>();
  for (const cabinet of cabinets) {
    const key = `${Math.floor(cabinet.x / UTILITY_CABINETS.chunkMetres)},${Math.floor(cabinet.z / UTILITY_CABINETS.chunkMetres)}`;
    cells.set(key, [...(cells.get(key) ?? []), cabinet]);
  }
  return [...cells.values()];
}

function placement(cabinet: Cabinet, target: THREE.Matrix4, lift = 0, scale = 1): THREE.Matrix4 {
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), cabinet.yaw);
  return target.compose(new THREE.Vector3(cabinet.x, cabinet.y + lift, cabinet.z), spin, new THREE.Vector3(scale, 1, scale));
}

export function buildUtilityCabinets(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const cabinets = planUtilityCabinets(world);
  const group = new THREE.Group();
  group.name = 'Utility cabinets';
  const overlays: THREE.Object3D[] = [];
  if (!cabinets.length) return { group, overlays };
  const matrix = new THREE.Matrix4();
  const kinds = ['transformer', 'controller', 'pedestal'] as const;
  const byVariant = kinds.map((kind) => chunkCabinets(cabinets.filter((cabinet) => cabinet.kind === kind)));
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(UTILITY_CABINETS.shadowUrl), transparent: true,
    opacity: UTILITY_CABINETS.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  byVariant.forEach((cells, variant) => {
    for (const members of cells) {
      const shadows = new THREE.InstancedMesh(cabinetShadowGeometry(variant), shadowMaterial, members.length);
      members.forEach((cabinet, index) => shadows.setMatrixAt(index, placement(cabinet, matrix, UTILITY_CABINETS.sink + UTILITY_CABINETS.shadowLift, UTILITY_CABINETS.shadowReach)));
      shadows.computeBoundingSphere();
      shadows.layers.set(UNREFLECTED_LAYER);
      group.add(shadows);
      overlays.push(shadows);
    }
  });
  void new GLTFLoader().loadAsync(UTILITY_CABINETS.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const placed = new THREE.Matrix4();
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const owner = part.parent && /Cabinet\d$/.test(part.parent.name) ? part.parent.name : part.name;
      for (const members of byVariant[Number(/(\d+)$/.exec(owner)?.[1] ?? '-1')] ?? []) {
        const batch = new THREE.InstancedMesh(part.geometry, part.material, members.length);
        members.forEach((cabinet, index) => batch.setMatrixAt(index, placed.multiplyMatrices(placement(cabinet, matrix), part.matrixWorld)));
        batch.computeBoundingSphere();
        batch.castShadow = true;
        batch.receiveShadow = true;
        group.add(batch);
      }
    });
  }).catch((error: unknown) => console.warn('Could not load utility cabinets.', error));
  return { group, overlays };
}
