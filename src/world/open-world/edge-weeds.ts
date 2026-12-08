import * as THREE from 'three';
import { indexRoads, onAnyRoad, roadIndexAt, roadSample, type Road } from '../../../sim/world/roads.ts';
import { STREET_CROSSING, TOWN } from '../../../sim/world/town.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { garageApronDistance, STREET_EDGE } from './town-curbs.ts';

export type WeedSpot = 'edge' | 'joint' | 'gutter';

export const EDGE_WEEDS = {
  url: 'textures/edge-weeds.webp',
  seed: 0x3eed,
  columns: 4,
  rows: 2,
  card: 0.5,
  edgeVariants: [0, 1, 2, 3, 4, 5, 7],
  edgeWeights: [0.2, 0.2, 0.08, 0.2, 0.08, 0.12, 0.12],
  smallVariants: [6, 3],
  edgeStep: [0.2, 0.55],
  edgeChance: 0.88,
  edgeSpread: 0.35,
  edgeInset: 0.15,
  edgeScale: [0.9, 1.7],
  jointChance: 0.1,
  jointInset: [0.5, 3.5],
  jointScale: [0.55, 1],
  gutterStep: 4,
  gutterChance: 0.22,
  gutterInset: 0.03,
  gutterScale: [0.5, 0.9],
  junctionMargin: 2,
  drivewayMargin: 0.8,
  blockMargin: 0.5,
  lampClearance: 0.5,
  alphaTest: 0.35,
  roughness: 0.85,
  tint: 0x9ea488,
  chunkMetres: 200,
} as const;

export interface Weed {
  readonly spot: WeedSpot;
  readonly variant: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

function pick(random: () => number): number {
  const roll = random();
  let total = 0;
  for (const [index, weight] of EDGE_WEEDS.edgeWeights.entries()) {
    total += weight;
    if (roll < total) return EDGE_WEEDS.edgeVariants[index] ?? 0;
  }
  return EDGE_WEEDS.edgeVariants[0];
}

function blocked(world: World, others: ReturnType<typeof indexRoads>, x: number, z: number): boolean {
  if (onAnyRoad(others, x, z, EDGE_WEEDS.junctionMargin)) return true;
  if (world.garages.some((garage) => garageApronDistance(garage, x, z) < EDGE_WEEDS.drivewayMargin)) return true;
  if (world.lampPosts.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < EDGE_WEEDS.lampClearance)) return true;
  const margin = EDGE_WEEDS.blockMargin;
  return world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin);
}

function weedAt(road: Road, s: number, side: number, out: number, y: number, spot: WeedSpot, variant: number, scale: number, random: () => number): Weed {
  const sample = roadSample(road, roadIndexAt(road, s));
  const lateral = side * (road.halfWidth + out);
  return { spot, variant, scale, y, x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral, yaw: random() * Math.PI };
}

export function planEdgeWeeds(world: World): Weed[] {
  const random = seededRandom(world.map.seed ^ EDGE_WEEDS.seed);
  const weeds: Weed[] = [];
  const keep = (others: ReturnType<typeof indexRoads>, weed: Weed): void => {
    if (!blocked(world, others, weed.x, weed.z)) weeds.push(weed);
  };
  const [small, crab] = EDGE_WEEDS.smallVariants;
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    const others = indexRoads(world.roads.filter((other) => other !== road));
    for (const side of [-1, 1]) {
      for (let s = 0; s < road.length; s += between(random, ...EDGE_WEEDS.edgeStep)) {
        if (random() > EDGE_WEEDS.edgeChance) continue;
        const out = TOWN.sidewalkWidth - EDGE_WEEDS.edgeInset + Math.abs(between(random, -1, 1) * between(random, 0, 1)) * EDGE_WEEDS.edgeSpread * 2;
        keep(others, weedAt(road, s, side, out, STREET_EDGE.gradeY, 'edge', pick(random), between(random, ...EDGE_WEEDS.edgeScale), random));
      }
      for (let s = STREET_EDGE.walkJointMetres; s < road.length; s += STREET_EDGE.walkJointMetres) {
        if (random() > EDGE_WEEDS.jointChance) continue;
        keep(others, weedAt(road, s, side, between(random, ...EDGE_WEEDS.jointInset), STREET_CROSSING.walkY - 0.01, 'joint', small, between(random, ...EDGE_WEEDS.jointScale), random));
      }
      for (let s = random() * EDGE_WEEDS.gutterStep; s < road.length; s += EDGE_WEEDS.gutterStep) {
        if (random() > EDGE_WEEDS.gutterChance) continue;
        keep(others, weedAt(road, s, side, -EDGE_WEEDS.gutterInset, 0, 'gutter', random() < 0.5 ? small : crab, between(random, ...EDGE_WEEDS.gutterScale), random));
      }
    }
  }
  return weeds;
}

export function weedCardGeometry(variant: number): THREE.BufferGeometry {
  const { columns, rows, card } = EDGE_WEEDS;
  const column = variant % columns, row = rows - 1 - Math.floor(variant / columns);
  const quads = [0, Math.PI / 2].map((turn) => new THREE.PlaneGeometry(card, card).translate(0, card / 2, 0).rotateY(turn));
  const positions: number[] = [], uvs: number[] = [], normals: number[] = [], indices: number[] = [];
  for (const quad of quads) {
    const base = positions.length / 3;
    const position = quad.getAttribute('position'), uv = quad.getAttribute('uv');
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      uvs.push((column + uv.getX(i)) / columns, (row + uv.getY(i)) / rows);
      normals.push(0, 1, 0);
    }
    const index = quad.getIndex();
    if (!index) continue;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      indices.push(base + a, base + b, base + c, base + a, base + c, base + b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

export function chunkWeeds(weeds: readonly Weed[]): Map<string, Weed[]> {
  const cells = new Map<string, Weed[]>();
  for (const weed of weeds) {
    const key = `${weed.variant}:${Math.floor(weed.x / EDGE_WEEDS.chunkMetres)},${Math.floor(weed.z / EDGE_WEEDS.chunkMetres)}`;
    const cell = cells.get(key) ?? [];
    cell.push(weed);
    cells.set(key, cell);
  }
  return cells;
}

export function buildEdgeWeeds(world: World): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Sidewalk edge weeds';
  const texture = new THREE.TextureLoader().load(EDGE_WEEDS.url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map: texture, alphaTest: EDGE_WEEDS.alphaTest, roughness: EDGE_WEEDS.roughness, color: EDGE_WEEDS.tint });
  const geometries = new Map<number, THREE.BufferGeometry>();
  const matrix = new THREE.Matrix4(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const members of chunkWeeds(planEdgeWeeds(world)).values()) {
    const variant = members[0]?.variant ?? 0;
    const geometry = geometries.get(variant) ?? weedCardGeometry(variant);
    geometries.set(variant, geometry);
    const mesh = new THREE.InstancedMesh(geometry, material, members.length);
    members.forEach((weed, index) => mesh.setMatrixAt(index, matrix.compose(new THREE.Vector3(weed.x, weed.y, weed.z), spin.setFromAxisAngle(up, weed.yaw), new THREE.Vector3(weed.scale, weed.scale, weed.scale))));
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
  }
  return group;
}
