import type * as THREE from 'three';
import { lerp, mod, smoothstep } from '../../../sim/math.ts';
import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { clearPlants } from './clearings.ts';
import { HOUSE_ROW, PLANT_ROW, type Dress } from './dress.ts';
import { coarseLocator, inHeadland } from './ground-plan.ts';
import { HILLSIDE } from './hillside.ts';
import { MASS } from './land.ts';
import { tileAt } from './place.ts';

export interface SlopeGrowth {
  readonly kinds: readonly string[];
  readonly cell: number;
  readonly share: number;
  readonly scale: readonly [number, number];
  readonly sunk: number;
}

export const SLOPE_PLANTS = {
  seed: 93,
  discs: [{ station: 440, lateral: -20, radius: 165 }, { station: 246, lateral: -44, radius: 84 }, { station: 60, lateral: -42, radius: 70 }],
  shore: 2.6,
  road: 17.5,
  house: 9,
  growths: [
    { kinds: ['umbrella', 'umbrella', 'umbrella', 'cypress', 'olive'], cell: 21, share: 0.62, scale: [0.62, 1.05], sunk: 0.35 },
    { kinds: ['scrub', 'scrub', 'lucida', 'burchell'], cell: 5.4, share: 0.84, scale: [1, 1.9], sunk: 0.22 },
    { kinds: ['grass'], cell: 3.6, share: 0.55, scale: [1.1, 2], sunk: 0.05 },
  ] as readonly SlopeGrowth[],
} as const;

export const STANDS = { kinds: ['umbrella', 'cypress', 'olive'], size: [0.6, 1.16], clear: [40, 110] } as const;

const [scatter, spread] = MASS.hash, part = (value: number): number => value - Math.floor(value);

const hashed = (x: number, z: number): number => {
  const a = part(x * scatter), b = part(z * scatter), both = a * (b + spread) + b * (a + spread) + a * (a + spread);
  return part((a + b + both * 2) * (a + both));
};

const rolling = (x: number, z: number): number => {
  const column = Math.floor(x), row = Math.floor(z), across = smoothstep(0, 1, x - column), along = smoothstep(0, 1, z - row);
  return lerp(lerp(hashed(column, row), hashed(column + 1, row), across), lerp(hashed(column, row + 1), hashed(column + 1, row + 1), across), along);
};

export const standAt = (x: number, z: number): number => {
  const { metres: [wide, near], shares, apart, from } = HILLSIDE.grove, sine = Math.sin(HILLSIDE.wide.turn), cosine = Math.cos(HILLSIDE.wide.turn), across = cosine * x + sine * z, along = cosine * z - sine * x;
  return smoothstep(from[0], from[1], rolling(across / wide, along / wide) * shares[0] + rolling(across / near + apart[0], along / near + apart[1]) * shares[1]);
};

export function inStands(track: Track, { note, plants }: Dress): Float32Array {
  const grown = plants.slice(), locate = coarseLocator(track), trees = note.plants.map((name) => STANDS.kinds.some((kind) => name.startsWith(`${kind}-`)));
  for (let row = 0; row < grown.length; row += Object.keys(PLANT_ROW).length) {
    if (!trees[grown[row + PLANT_ROW.piece] ?? -1]) continue;
    const x = grown[row + PLANT_ROW.x] ?? 0, z = grown[row + PLANT_ROW.z] ?? 0, away = smoothstep(STANDS.clear[0], STANDS.clear[1], Math.abs(locate(x, z).lateral));
    grown[row + PLANT_ROW.scale] = (grown[row + PLANT_ROW.scale] ?? 1) * lerp(1, lerp(STANDS.size[0], STANDS.size[1], standAt(x, z)), away);
  }
  return grown;
}

export function pickSites(position: { readonly count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number }, allowed: (x: number, y: number, z: number) => boolean, cell: number, share: number, random: Random): number[] {
  const taken = new Set<string>(), sites: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i), key = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    if (taken.has(key) || !allowed(x, position.getY(i), z)) continue;
    taken.add(key);
    if (random() < share) sites.push(i);
  }
  return sites;
}

export function slopePlants(track: Track, land: THREE.BufferGeometry, dress: Dress): Float32Array {
  const random = seededRandom(SLOPE_PLANTS.seed), locate = coarseLocator(track), position = land.getAttribute('position'), wide = Object.keys(PLANT_ROW).length, homeWide = Object.keys(HOUSE_ROW).length, rows: number[] = [];
  const discs = SLOPE_PLANTS.discs.map(({ station, lateral, radius }) => ({ ...tileAt(track, { station, lateral, y: 0, size: [1, 1, 1] }), radius })), homes: [number, number][] = [];
  const inside = (x: number, z: number): boolean => discs.some((disc) => Math.hypot(x - disc.x, z - disc.z) < disc.radius);
  for (let i = 0; i < dress.houses.length; i += homeWide) {
    const x = dress.houses[i + HOUSE_ROW.x] ?? 0, z = dress.houses[i + HOUSE_ROW.z] ?? 0;
    if (inside(x, z)) homes.push([x, z]);
  }
  const known = new Map<string, boolean>(), allowed = (x: number, y: number, z: number): boolean => {
    if (y < SLOPE_PLANTS.shore || !inside(x, z)) return false;
    const key = `${x.toFixed(1)},${z.toFixed(1)}`, seen = known.get(key);
    if (seen !== undefined) return seen;
    const at = locate(x, z), open = (inHeadland(at.station) || Math.abs(at.lateral) > SLOPE_PLANTS.road) && homes.every(([hx, hz]) => Math.hypot(hx - x, hz - z) > SLOPE_PLANTS.house);
    known.set(key, open);
    return open;
  };
  for (const { kinds, cell, share, scale, sunk } of SLOPE_PLANTS.growths) {
    const pieces = kinds.flatMap((kind) => dress.note.plants.flatMap((name, piece) => name.split('-')[0] === kind ? [piece] : []));
    if (pieces.length === 0) continue;
    for (const site of pickSites(position, allowed, cell, share, random)) {
      const x = position.getX(site), z = position.getZ(site), row = new Array<number>(wide).fill(0);
      row[PLANT_ROW.piece] = pieces[Math.floor(random() * pieces.length)] ?? 0;
      row[PLANT_ROW.x] = x;
      row[PLANT_ROW.y] = position.getY(site) - sunk;
      row[PLANT_ROW.z] = z;
      row[PLANT_ROW.yaw] = random() * Math.PI * 2;
      row[PLANT_ROW.lean] = (random() - 0.5) * 0.12;
      row[PLANT_ROW.scale] = between(random, scale[0], scale[1]);
      row[PLANT_ROW.station] = mod(locate(x, z).station, COURSE_METRES);
      row[PLANT_ROW.seed] = random();
      rows.push(...row);
    }
  }
  return Float32Array.from(rows);
}

export function withSlopePlants(track: Track, land: THREE.BufferGeometry, dress: Dress): Dress {
  const extra = slopePlants(track, land, dress), plants = new Float32Array(dress.plants.length + extra.length);
  plants.set(dress.plants);
  plants.set(extra, dress.plants.length);
  return clearPlants(track, { ...dress, plants: inStands(track, { ...dress, plants }) });
}
