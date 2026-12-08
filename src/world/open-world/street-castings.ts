import * as THREE from 'three';
import { indexRoads, onAnyRoad, roadIndexAt, roadSample, type Road } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';

export type CastingKind = 'sewer' | 'storm' | 'grate' | 'valve';

export const STREET_CASTINGS = {
  colourUrl: 'textures/street-castings.webp',
  normalUrl: 'textures/street-castings-normal.webp',
  seed: 1873,
  tiles: {
    sewer: { size: 1.1, slot: [0, 1], footprint: 0.52 },
    storm: { size: 1.1, slot: [1, 1], footprint: 0.52 },
    grate: { size: 1.4, slot: [0, 0], footprint: 0.38 },
    valve: { size: 0.42, slot: [1, 0], footprint: 0.27 },
  },
  manholeSpacing: [55, 105],
  laneOffset: [0.9, 2.6],
  stormShare: 0.35,
  grateSpacing: [60, 120],
  grateInset: 0.62,
  valveSpacing: [35, 80],
  valveEdge: 1.1,
  crossingClearance: 3.5,
  blockMargin: 1,
  yawJitter: 0.5,
  lift: 0.021,
  normalScale: 1.1,
} as const;

export const CASTING_ROUGHNESS = `#include <roughnessmap_fragment>
roughnessFactor *= texture2D(normalMap, vNormalMapUv).a;`;

export interface Casting {
  readonly kind: CastingKind;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

function clear(world: World, others: ReturnType<typeof indexRoads>, x: number, z: number): boolean {
  if (onAnyRoad(others, x, z, STREET_CASTINGS.crossingClearance)) return false;
  const margin = STREET_CASTINGS.blockMargin;
  return !world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin);
}

function walk(road: Road, spacing: readonly [number, number], random: () => number, visit: (s: number) => void): void {
  for (let s = between(random, ...spacing) / 2; s < road.length; s += between(random, ...spacing)) visit(s);
}

export function planStreetCastings(world: World): Casting[] {
  const random = seededRandom(world.map.seed ^ STREET_CASTINGS.seed);
  const castings: Casting[] = [];
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    const others = indexRoads(world.roads.filter((other) => other !== road));
    const at = (s: number, lateral: number, kind: CastingKind, yaw: number): void => {
      const sample = roadSample(road, roadIndexAt(road, s));
      const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
      if (!clear(world, others, x, z)) return;
      castings.push({ kind, x, z, yaw: Math.atan2(sample.tx, sample.tz) + yaw });
    };
    walk(road, STREET_CASTINGS.manholeSpacing, random, (s) => {
      const side = random() < 0.5 ? -1 : 1;
      at(s, side * between(random, ...STREET_CASTINGS.laneOffset), random() < STREET_CASTINGS.stormShare ? 'storm' : 'sewer', random() * Math.PI * 2);
    });
    walk(road, STREET_CASTINGS.grateSpacing, random, (s) => {
      const side = random() < 0.5 ? -1 : 1;
      at(s, side * (road.halfWidth - STREET_CASTINGS.grateInset), 'grate', side * Math.PI / 2);
    });
    walk(road, STREET_CASTINGS.valveSpacing, random, (s) => {
      const side = random() < 0.5 ? -1 : 1;
      at(s, side * between(random, 0.5, road.halfWidth - STREET_CASTINGS.valveEdge), 'valve', between(random, -STREET_CASTINGS.yawJitter, STREET_CASTINGS.yawJitter));
    });
  }
  return castings;
}

export function castingGeometry(kind: CastingKind): THREE.BufferGeometry {
  const tile = STREET_CASTINGS.tiles[kind];
  const geometry = new THREE.PlaneGeometry(tile.size, tile.size).rotateX(-Math.PI / 2);
  const uv = geometry.getAttribute('uv');
  const [column, row] = tile.slot;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (column + uv.getX(i)) / 2, (row + uv.getY(i)) / 2);
  return geometry;
}

export interface StreetCastings {
  readonly group: THREE.Group;
  dispose(): void;
}

export function buildStreetCastings(world: World, hideFromAo: (object: THREE.Object3D) => void): StreetCastings {
  const castings = planStreetCastings(world);
  const group = new THREE.Group();
  group.name = 'Street castings';
  if (!castings.length) return { group, dispose() {} };
  const loader = new THREE.TextureLoader();
  const colour = loader.load(STREET_CASTINGS.colourUrl);
  colour.colorSpace = THREE.SRGBColorSpace;
  colour.anisotropy = 8;
  const normal = loader.load(STREET_CASTINGS.normalUrl);
  normal.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({
    map: colour, normalMap: normal, normalScale: new THREE.Vector2(STREET_CASTINGS.normalScale, STREET_CASTINGS.normalScale),
    roughness: 1, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', CASTING_ROUGHNESS);
  };
  const matrix = new THREE.Matrix4(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  const geometries: THREE.BufferGeometry[] = [];
  for (const kind of ['sewer', 'storm', 'grate', 'valve'] as const) {
    const members = castings.filter((casting) => casting.kind === kind);
    if (!members.length) continue;
    const geometry = castingGeometry(kind);
    geometries.push(geometry);
    const mesh = new THREE.InstancedMesh(geometry, material, members.length);
    members.forEach((casting, index) => mesh.setMatrixAt(index, matrix.compose(new THREE.Vector3(casting.x, STREET_CASTINGS.lift, casting.z), spin.setFromAxisAngle(up, casting.yaw), one)));
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    hideFromAo(mesh);
    group.add(mesh);
  }
  return {
    group,
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      material.dispose();
      colour.dispose();
      normal.dispose();
    },
  };
}
