import * as THREE from 'three';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { TOWN } from '../../../sim/world/town.ts';
import { groundHeight, sandStartAt, type Block, type World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { moundSurfaceHeight } from './lush-grass.ts';
import { garageApronDistance } from './town-curbs.ts';

export const FOUNDATION_STRIPS = {
  url: 'textures/foundation-strips.webp',
  seed: 0xf0d,
  width: 0.95,
  tile: 6,
  variants: 2,
  cellInset: 0.004,
  groundY: -0.03,
  lift: 0.012,
  piece: 1,
  roadClearance: TOWN.curbWidth + TOWN.sidewalkWidth + 0.6,
  drivewayMargin: 1.2,
  sandMargin: 5,
  mulchShare: { house: 0.75, cafe: 0.6, office: 0.45, shop: 0.3, tower: 0.25, warehouse: 0.05 },
  roughness: 0.95,
  chunkMetres: 200,
} as const;

type StripKind = keyof typeof FOUNDATION_STRIPS.mulchShare;

export interface StripRun {
  readonly variant: number;
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly nx: number;
  readonly nz: number;
  readonly v0: number;
}

function stripKind(block: Block): StripKind | null {
  if (block.streetBuilding || block.openingLot) return null;
  return block.kind === 'garage' || block.kind === 'roadside' ? null : block.kind;
}

export function stripGroundOpen(world: World, x: number, z: number): boolean {
  if (onAnyRoad(world.index, x, z, FOUNDATION_STRIPS.roadClearance)) return false;
  if (z > sandStartAt(world, x) - FOUNDATION_STRIPS.sandMargin) return false;
  if (groundHeight(world, x, z) !== 0) return false;
  if (world.mounds.some((mound) => moundSurfaceHeight(mound, x, z) > 0)) return false;
  return !world.garages.some((garage) => garageApronDistance(garage, x, z) < FOUNDATION_STRIPS.drivewayMargin);
}

function insideOther(world: World, self: Block, x: number, z: number): boolean {
  return world.blocks.some((block) => block !== self && x > block.minX && x < block.maxX && z > block.minZ && z < block.maxZ);
}

export function planFoundationStrips(world: World): StripRun[] {
  const random = seededRandom(world.map.seed ^ FOUNDATION_STRIPS.seed);
  const { width, piece, tile } = FOUNDATION_STRIPS;
  const runs: StripRun[] = [];
  for (const block of world.blocks) {
    const kind = stripKind(block);
    if (!kind) continue;
    const variant = random() < FOUNDATION_STRIPS.mulchShare[kind] ? 1 : 0;
    const phase = random();
    const sides = [
      { ax: block.minX - width, az: block.minZ, bx: block.maxX + width, bz: block.minZ, nx: 0, nz: -1 },
      { ax: block.maxX + width, az: block.maxZ, bx: block.minX - width, bz: block.maxZ, nx: 0, nz: 1 },
      { ax: block.minX, az: block.maxZ, bx: block.minX, bz: block.minZ, nx: -1, nz: 0 },
      { ax: block.maxX, az: block.minZ, bx: block.maxX, bz: block.maxZ, nx: 1, nz: 0 },
    ];
    for (const side of sides) {
      const length = Math.hypot(side.bx - side.ax, side.bz - side.az);
      const pieces = Math.max(1, Math.round(length / piece));
      const tx = (side.bx - side.ax) / length, tz = (side.bz - side.az) / length;
      const step = length / pieces;
      let start: number | null = null;
      const close = (end: number): void => {
        if (start === null) return;
        runs.push({ variant, nx: side.nx, nz: side.nz, ax: side.ax + tx * start, az: side.az + tz * start, bx: side.ax + tx * end, bz: side.az + tz * end, v0: phase + start / tile });
        start = null;
      };
      for (let k = 0; k < pieces; k++) {
        const s = (k + 0.5) * step;
        const x = side.ax + tx * s + side.nx * width / 2, z = side.az + tz * s + side.nz * width / 2;
        const open = stripGroundOpen(world, x, z) && !insideOther(world, block, x, z);
        if (open && start === null) start = k * step;
        if (!open) close(k * step);
      }
      close(length);
    }
  }
  return runs;
}

export function stripUv(variant: number, across: number): number {
  const { variants, cellInset } = FOUNDATION_STRIPS;
  return (variant + cellInset + across * (1 - 2 * cellInset)) / variants;
}

function appendRun(run: StripRun, positions: number[], uvs: number[], indices: number[]): void {
  const { width, tile, groundY, lift } = FOUNDATION_STRIPS;
  const y = groundY + lift;
  const length = Math.hypot(run.bx - run.ax, run.bz - run.az);
  const base = positions.length / 3;
  const v1 = run.v0 + length / tile;
  const inner = stripUv(run.variant, 0), outer = stripUv(run.variant, 1);
  positions.push(run.ax, y, run.az, run.ax + run.nx * width, y, run.az + run.nz * width, run.bx, y, run.bz, run.bx + run.nx * width, y, run.bz + run.nz * width);
  uvs.push(inner, run.v0, outer, run.v0, inner, v1, outer, v1);
  const cross = (run.bx - run.ax) * run.nz - (run.bz - run.az) * run.nx;
  if (cross > 0) indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  else indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
}

export function foundationGeometries(runs: readonly StripRun[]): THREE.BufferGeometry[] {
  const cells = new Map<string, StripRun[]>();
  for (const run of runs) {
    const key = `${Math.floor(run.ax / FOUNDATION_STRIPS.chunkMetres)},${Math.floor(run.az / FOUNDATION_STRIPS.chunkMetres)}`;
    cells.set(key, [...(cells.get(key) ?? []), run]);
  }
  return [...cells.values()].map((members) => {
    const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (const run of members) appendRun(run, positions, uvs, indices);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  });
}

export function buildFoundationStrips(world: World): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Foundation drip strips';
  const texture = new THREE.TextureLoader().load(FOUNDATION_STRIPS.url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({
    map: texture, transparent: true, depthWrite: false, roughness: FOUNDATION_STRIPS.roughness,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  for (const geometry of foundationGeometries(planFoundationStrips(world))) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
  }
  return group;
}
