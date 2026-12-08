import * as THREE from 'three';
import type { Block, BlockKind, World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { BUILDINGS } from './town-buildings.ts';

export const FACADE_STREAKS = {
  url: 'textures/facade-streaks.webp',
  seed: 0x57ea,
  variants: 4,
  width: [3.2, 7.5],
  gap: [0.2, 3.5],
  skip: 0.25,
  topInset: 0.03,
  standoff: 0.14,
  groundClearance: 0.4,
  cornerInset: 0.3,
  colour: 0x2a2620,
  opacity: 0.6,
  roughness: 0.92,
  chunkMetres: 200,
} as const;

const STREAK_KINDS: readonly BlockKind[] = ['warehouse', 'shop', 'cafe', 'office', 'tower'];
const TALL_KINDS: readonly BlockKind[] = ['office', 'tower'];

export interface Streak {
  readonly variant: number;
  readonly x: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly flip: boolean;
}

export function streakRoof(block: Block): number {
  return TALL_KINDS.includes(block.kind) ? Math.min(BUILDINGS.podium, block.height) : block.height;
}

export function planFacadeStreaks(world: World): Streak[] {
  const random = seededRandom(world.map.seed ^ FACADE_STREAKS.seed);
  const streaks: Streak[] = [];
  for (const block of world.blocks) {
    if (block.streetBuilding || block.openingLot || !STREAK_KINDS.includes(block.kind)) continue;
    const top = streakRoof(block) - FACADE_STREAKS.topInset;
    const faces = [
      { ax: block.minX, az: block.minZ, tx: 1, tz: 0, nx: 0, nz: -1, length: block.maxX - block.minX },
      { ax: block.maxX, az: block.maxZ, tx: -1, tz: 0, nx: 0, nz: 1, length: block.maxX - block.minX },
      { ax: block.minX, az: block.maxZ, tx: 0, tz: -1, nx: -1, nz: 0, length: block.maxZ - block.minZ },
      { ax: block.maxX, az: block.minZ, tx: 0, tz: 1, nx: 1, nz: 0, length: block.maxZ - block.minZ },
    ];
    for (const face of faces) {
      const end = face.length - FACADE_STREAKS.cornerInset;
      let s = between(random, FACADE_STREAKS.cornerInset, FACADE_STREAKS.gap[1]);
      while (s < end - 1) {
        const width = Math.min(between(random, ...FACADE_STREAKS.width), end - s);
        if (random() > FACADE_STREAKS.skip && width > 1) {
          const centre = s + width / 2;
          streaks.push({
            variant: Math.floor(random() * FACADE_STREAKS.variants), top, width, flip: random() < 0.5,
            height: Math.min(width, top - FACADE_STREAKS.groundClearance),
            x: face.ax + face.tx * centre + face.nx * FACADE_STREAKS.standoff, z: face.az + face.tz * centre + face.nz * FACADE_STREAKS.standoff,
            tx: face.tx, tz: face.tz, nx: face.nx, nz: face.nz,
          });
        }
        s += width + between(random, ...FACADE_STREAKS.gap);
      }
    }
  }
  return streaks;
}

function appendStreak(streak: Streak, positions: number[], normals: number[], uvs: number[], indices: number[]): void {
  const base = positions.length / 3;
  const half = streak.width / 2, bottom = streak.top - streak.height;
  const u0 = (streak.variant + (streak.flip ? 1 : 0)) / FACADE_STREAKS.variants, u1 = (streak.variant + (streak.flip ? 0 : 1)) / FACADE_STREAKS.variants;
  const v0 = 1 - streak.height / streak.width;
  for (const [along, y, u, v] of [[-half, bottom, u0, v0], [half, bottom, u1, v0], [-half, streak.top, u0, 1], [half, streak.top, u1, 1]] as const) {
    positions.push(streak.x + streak.tx * along, y, streak.z + streak.tz * along);
    normals.push(streak.nx, 0, streak.nz);
    uvs.push(u, v);
  }
  const facing = streak.tx * streak.nz - streak.tz * streak.nx;
  if (facing > 0) indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  else indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
}

export function streakGeometries(streaks: readonly Streak[]): THREE.BufferGeometry[] {
  const cells = new Map<string, Streak[]>();
  for (const streak of streaks) {
    const key = `${Math.floor(streak.x / FACADE_STREAKS.chunkMetres)},${Math.floor(streak.z / FACADE_STREAKS.chunkMetres)}`;
    cells.set(key, [...(cells.get(key) ?? []), streak]);
  }
  return [...cells.values()].map((members) => {
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (const streak of members) appendStreak(streak, positions, normals, uvs, indices);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  });
}

export function buildFacadeStreaks(world: World): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Facade runoff streaks';
  const texture = new THREE.TextureLoader().load(FACADE_STREAKS.url);
  texture.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({
    color: FACADE_STREAKS.colour, alphaMap: texture, transparent: true, opacity: FACADE_STREAKS.opacity, depthWrite: false,
    roughness: FACADE_STREAKS.roughness, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  for (const geometry of streakGeometries(planFacadeStreaks(world))) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
  }
  return group;
}
