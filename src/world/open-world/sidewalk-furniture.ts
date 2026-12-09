import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { vec } from '../../../sim/body.ts';
import { fixtureBox, registerFixture, type Fixture, type FixturePart } from '../../../sim/world/roadside-impacts.ts';
import { indexRoads, onAnyRoad, roadIndexAt, roadSample, type Road } from '../../../sim/world/roads.ts';
import { STREET_CROSSING, TOWN, townCrossings } from '../../../sim/world/town.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { bindFixtureInstance, fixturePart } from './fixture-view.ts';
import { garageApronDistance, STREET_EDGE } from './town-curbs.ts';

export type FurnitureKind = 'bench' | 'racks';

export const SIDEWALK_FURNITURE = {
  url: 'models/scenery/sidewalk-furniture.glb',
  shadowUrl: 'models/scenery/sidewalk-furniture-shadow.png',
  seed: 0x5b3e,
  kinds: {
    bench: { variant: 0, spacing: [55, 110], fromCurb: 2.85, footprint: 1, facesRoad: true },
    racks: { variant: 1, spacing: [70, 150], fromCurb: 0.95, footprint: 0.8, facesRoad: false },
  },
  mass: { bench: 49, racks: 29 },
  variants: 2,
  junctionClearance: 4,
  crossingClearance: 9,
  drivewayClearance: 1.6,
  lampClearance: 1.6,
  blockMargin: 0.4,
  minSpacing: 6,
  yawJitter: 0.04,
  flatWalk: STREET_CROSSING.landingEnd + STREET_EDGE.landingMetres,
  shoulderStart: TOWN.sidewalkWidth - STREET_EDGE.grassShoulder,
  sink: 0.008,
  shadowReach: 3.4,
  shadowLift: 0.006,
  shadowOpacity: 0.78,
  chunkMetres: 120,
} as const;

export interface Furniture {
  readonly kind: FurnitureKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export function walkHeight(fromCurb: number): number {
  const { flatWalk, shoulderStart } = SIDEWALK_FURNITURE;
  const t = Math.min(1, Math.max(0, (fromCurb - flatWalk) / (shoulderStart - flatWalk)));
  return STREET_CROSSING.walkY + (TOWN.curbHeight - STREET_EDGE.backfall - STREET_CROSSING.walkY) * t;
}

function clear(world: World, others: ReturnType<typeof indexRoads>, placed: readonly Furniture[], x: number, z: number, reach: number): boolean {
  const furniture = SIDEWALK_FURNITURE;
  if (onAnyRoad(others, x, z, furniture.junctionClearance)) return false;
  if (townCrossings(world).some((crossing) => Math.hypot(crossing.x - x, crossing.z - z) < furniture.crossingClearance)) return false;
  if (world.garages.some((garage) => garageApronDistance(garage, x, z) < furniture.drivewayClearance + reach)) return false;
  if (world.lampPosts.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < furniture.lampClearance + reach)) return false;
  if (placed.some((other) => Math.hypot(other.x - x, other.z - z) < furniture.minSpacing)) return false;
  const margin = furniture.blockMargin + reach;
  return !world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin);
}

function line(world: World, road: Road, kind: FurnitureKind, random: () => number, placed: Furniture[]): void {
  const spec = SIDEWALK_FURNITURE.kinds[kind];
  const others = indexRoads(world.roads.filter((other) => other !== road));
  const [near, far] = spec.spacing;
  for (let s = between(random, near, far) / 2; s < road.length; s += between(random, near, far)) {
    const side = random() < 0.5 ? -1 : 1;
    const sample = roadSample(road, roadIndexAt(road, s));
    const lateral = side * (road.halfWidth + spec.fromCurb);
    const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
    if (!clear(world, others, placed, x, z, spec.footprint)) continue;
    const facing = spec.facesRoad ? -side : side;
    placed.push({
      kind, x, z, y: walkHeight(spec.fromCurb) - SIDEWALK_FURNITURE.sink,
      yaw: Math.atan2(facing * sample.nx, facing * sample.nz) + between(random, -SIDEWALK_FURNITURE.yawJitter, SIDEWALK_FURNITURE.yawJitter),
    });
  }
}

export function planSidewalkFurniture(world: World): Furniture[] {
  const random = seededRandom(world.map.seed ^ SIDEWALK_FURNITURE.seed);
  const placed: Furniture[] = [];
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    line(world, road, 'bench', random, placed);
    line(world, road, 'racks', random, placed);
  }
  return placed;
}

export function furnitureShadowGeometry(variant: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (variant + uv.getX(i)) / SIDEWALK_FURNITURE.variants);
  return geometry;
}

function placement(item: Furniture, target: THREE.Matrix4, lift = 0, scale = 1): THREE.Matrix4 {
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.yaw);
  return target.compose(new THREE.Vector3(item.x, item.y + lift, item.z), spin, new THREE.Vector3(scale, 1, scale));
}

export function chunked(items: readonly Furniture[]): Furniture[][] {
  const cells = new Map<string, Furniture[]>();
  for (const item of items) {
    const key = `${Math.floor(item.x / SIDEWALK_FURNITURE.chunkMetres)},${Math.floor(item.z / SIDEWALK_FURNITURE.chunkMetres)}`;
    const cell = cells.get(key) ?? [];
    cell.push(item);
    cells.set(key, cell);
  }
  return [...cells.values()];
}

export function buildSidewalkFurniture(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const items = planSidewalkFurniture(world);
  const group = new THREE.Group();
  group.name = 'Sidewalk furniture';
  const overlays: THREE.Object3D[] = [];
  if (!items.length) return { group, overlays };
  const matrix = new THREE.Matrix4();
  const shadowsByItem = new Map<Furniture, { mesh: THREE.InstancedMesh; index: number }>();
  const byVariant = (['bench', 'racks'] as const).map((kind) => items.filter((item) => item.kind === kind));
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(SIDEWALK_FURNITURE.shadowUrl), transparent: true,
    opacity: SIDEWALK_FURNITURE.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const chunks = byVariant.map((members) => chunked(members));
  chunks.forEach((groups, variant) => {
    for (const members of groups) {
      const shadows = new THREE.InstancedMesh(furnitureShadowGeometry(variant), shadowMaterial, members.length);
      members.forEach((item, index) => {
        shadows.setMatrixAt(index, placement(item, matrix, SIDEWALK_FURNITURE.sink + SIDEWALK_FURNITURE.shadowLift, SIDEWALK_FURNITURE.shadowReach));
        shadowsByItem.set(item, { mesh: shadows, index });
      });
      shadows.computeBoundingSphere();
      shadows.layers.set(UNREFLECTED_LAYER);
      group.add(shadows);
      overlays.push(shadows);
    }
  });
  void new GLTFLoader().loadAsync(SIDEWALK_FURNITURE.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const placed = new THREE.Matrix4();
    const fixtures = new Map<Furniture, { fixture: Fixture; body: FixturePart }>();
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const owner = part.parent && /Furniture\d$/.test(part.parent.name) ? part.parent.name : part.name;
      const groups = chunks[Number(/(\d+)$/.exec(owner)?.[1] ?? '-1')];
      if (!groups?.length) return;
      part.geometry.computeBoundingBox();
      const bounds = part.geometry.boundingBox?.clone().applyMatrix4(part.matrixWorld);
      if (!bounds) return;
      const centre = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      for (const members of groups) {
        const batch = new THREE.InstancedMesh(part.geometry, part.material, members.length);
        members.forEach((item, index) => {
          batch.setMatrixAt(index, placed.multiplyMatrices(placement(item, matrix), part.matrixWorld));
          let binding = fixtures.get(item);
          if (!binding) {
            const position = centre.clone().applyMatrix4(matrix);
            const shape = fixtureBox(position.x, position.y - size.y / 2, position.z, item.yaw, size.x, size.y, size.z);
            const fixture = registerFixture(world.roadside, 'furniture', [shape]);
            const body = fixturePart(fixture, vec(position.x, position.y, position.z), vec(size.x / 2, size.y / 2, size.z / 2), item.yaw, SIDEWALK_FURNITURE.mass[item.kind]);
            binding = { fixture, body };
            fixtures.set(item, binding);
            const shadow = shadowsByItem.get(item);
            if (shadow) bindFixtureInstance(fixture, null, shadow.mesh, shadow.index);
          }
          bindFixtureInstance(binding.fixture, binding.body, batch, index);
        });
        batch.computeBoundingSphere();
        batch.castShadow = true;
        batch.receiveShadow = true;
        group.add(batch);
      }
    });
  }).catch((error: unknown) => console.warn('Could not load sidewalk furniture.', error));
  return { group, overlays };
}
