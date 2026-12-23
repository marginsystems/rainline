import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { STATION } from '../../sim/mirage/course.ts';
import { gradientNoise, rolling } from '../../src/world/mirage/field-noise.ts';
import { inHeadland, LAND, terraced } from '../../src/world/mirage/ground-plan.ts';
import { GRID, townShare, type Land } from './land.ts';
import { lowered, smoothed } from './settle.ts';

export const COVER = {
  raw: 0.7,
  rawCape: 0.34,
  fine: 1,
  near: 5,
  wide: 24,
  terrace: 48,
  sunny: [0.6, 0.8],
  wild: { road: [24, 60], cape: { past: 30, from: [10, 26], along: [6, 26], growth: 0.55 } },
  ledge: { metres: 11.5, uneven: 0.42, beat: 1.63, tread: [0.3, 0.92], tilt: [0.055, -0.035], warp: 13, warpMetres: 150, from: [0.4, 0.78], zone: [-0.24, 0.14], zoneMetres: 310, broken: [-0.24, 0.14], brokenMetres: 46, apart: [7.3, -3.1] },
  rock: { steep: [0.88, 1.36], rough: 0.3, roughMetres: 10, crest: [1.1, 3.4], crestRough: 2.4, crestBasin: 0.35, crestHollow: 2, crestSteep: [0.34, 0.7], crestShare: 0.4, wear: [9, 40], wearSteep: [0.35, 0.8], wearShare: 0.3 },
  earth: { silt: [3.5, 18], patch: [0.1, 0.46], patchMetres: 44, apart: 60, share: 0.8, worn: [4, 26], wornShare: 0.42 },
  scrub: { base: 0.55, hollow: 0.09, hollowMost: 4, basin: 0.02, basinMost: 14, stream: 0.065, streamFrom: 3.2, wood: 1, woodMetres: 190, patch: 1.04, patchMetres: 52, shade: 0.14, steep: [1.05, 2], steepShare: 0.66, least: 0.19, onRock: 0.48, town: 0.35 },
} as const;

const leaning = (values: Float32Array, size: number, step: number, i: number, reach: number): readonly [number, number] => {
  const at = (k: number): number => values[clamp(k, 0, values.length - 1)] ?? 0, run = 2 * reach * step;
  return [(at(i + reach) - at(i - reach)) / run, (at(i + reach * size) - at(i - reach * size)) / run];
};

export function streams(heights: Float32Array, size: number): Float32Array {
  const order = new Float64Array(heights.length), flow = new Float32Array(heights.length).fill(1), low = 100, fine = 512;
  heights.forEach((height, i) => { order[i] = Math.round((height + low) * fine) * heights.length + i; });
  order.sort();
  for (let k = order.length - 1; k >= 0; k--) {
    const i = (order[k] ?? 0) % heights.length, column = i % size, row = (i - column) / size, here = heights[i] ?? 0;
    if (column < 1 || row < 1 || column > size - 2 || row > size - 2) continue;
    let sum = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) sum += Math.max(0, here - (heights[i + dz * size + dx] ?? 0)) ** 2 / (dx * dx + dz * dz || 1);
    if (sum <= 0) continue;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const to = i + dz * size + dx, drop = Math.max(0, here - (heights[to] ?? 0)) ** 2 / (dx * dx + dz * dz || 1);
      if (drop > 0) flow[to] = (flow[to] ?? 0) + (flow[i] ?? 0) * drop / sum;
    }
  }
  return flow;
}

export interface Cover {
  readonly relief: Float32Array;
  readonly rock: Float32Array;
  readonly earth: Float32Array;
  readonly scrub: Float32Array;
}

function capeShare(land: Land, i: number): number {
  const side = Math.abs(land.lateral[i] ?? 0), on = land.station[i] ?? 0, { cape } = COVER.wild;
  return inHeadland(on) && side < LAND.flankReach + cape.past ? smoothstep(...cape.from, side) * smoothstep(...cape.along, Math.min(on - STATION.tunnelFrom, STATION.tunnelTo - on)) : 0;
}

const wildness = (land: Land, i: number, x: number, z: number): number =>
  (inHeadland(land.station[i] ?? 0) ? Math.max(capeShare(land, i), smoothstep(LAND.flankReach, LAND.flankReach + COVER.wild.cape.past, Math.abs(land.lateral[i] ?? 0))) : smoothstep(...COVER.wild.road, Math.abs(land.lateral[i] ?? 0))) * (1 - townShare(x, z));

export function openLedges(): (x: number, z: number, height: number) => number {
  const { ledge } = COVER, warp = rolling(gradientNoise(409), 3);
  return (x, z, height) => {
    const even = (height + x * ledge.tilt[0] + z * ledge.tilt[1] + warp(x / ledge.warpMetres, z / ledge.warpMetres) * ledge.warp) / ledge.metres;
    return even + Math.sin(even * ledge.beat) * ledge.uneven;
  };
}

function ledged(land: Land, raw: Float32Array, broad: Float32Array): Float32Array {
  const { size, step } = land, sharp = smoothed(raw, size, COVER.fine), relief = new Float32Array(raw.length), zone = rolling(gradientNoise(401), 3), levels = openLedges(), broken = rolling(gradientNoise(419), 3), { ledge } = COVER;
  for (let i = 0; i < relief.length; i++) {
    const x = -GRID.half + i % size * step, z = -GRID.half + Math.floor(i / size) * step, wild = wildness(land, i, x, z), cape = capeShare(land, i), here = lerp(land.heights[i] ?? 0, lowered(sharp[i] ?? 0, land.lateral[i] ?? 0), lerp(COVER.raw, COVER.rawCape, cape) * wild), share = smoothstep(...ledge.from, Math.hypot(...leaning(broad, size, step, i, 2))) * wild;
    relief[i] = here;
    if (share <= 0 || here < LAND.seaLevel) continue;
    const level = levels(x, z, here), floor = Math.floor(level);
    const kept = share * Math.max(cape, smoothstep(...ledge.zone, zone(x / ledge.zoneMetres, z / ledge.zoneMetres))) * smoothstep(...ledge.broken, broken(x / ledge.brokenMetres + floor * ledge.apart[0], z / ledge.brokenMetres + floor * ledge.apart[1]));
    relief[i] = here + (floor + smoothstep(...ledge.tread, level - floor) - level) * ledge.metres * kept;
  }
  return relief;
}

export function coverLand(land: Land, raw: Float32Array): Cover {
  const { size, step, heights, wear, silt, station, lateral } = land, near = smoothed(heights, size, COVER.near), wide = smoothed(heights, size, COVER.wide), flow = streams(near, size), relief = ledged(land, raw, near), { rock: stone, earth: soil, scrub: grow } = COVER;
  const rock = new Float32Array(relief.length), earth = new Float32Array(relief.length), scrub = new Float32Array(relief.length), rough = rolling(gradientNoise(421), 4), wood = rolling(gradientNoise(431), 4), patch = rolling(gradientNoise(433), 4);
  for (let i = 0; i < relief.length; i++) {
    const x = -GRID.half + i % size * step, z = -GRID.half + Math.floor(i / size) * step, level = near[i] ?? 0, steep = Math.hypot(...leaning(relief, size, step, i, 1)), [bx, bz] = leaning(near, size, step, i, 2), broad = Math.hypot(bx, bz), hollow = level - (heights[i] ?? 0), basin = (wide[i] ?? 0) - level;
    const grain = rough(x / stone.roughMetres, z / stone.roughMetres), worn = wear[i] ?? 0, crest = smoothstep(...stone.crest, grain * stone.crestRough - basin * stone.crestBasin - hollow * stone.crestHollow) * smoothstep(...stone.crestSteep, broad) * stone.crestShare;
    const bare = clamp(smoothstep(...stone.steep, steep + grain * stone.rough) + crest + smoothstep(...stone.wear, worn) * stone.wearShare * smoothstep(...stone.wearSteep, broad), 0, 1);
    const spots = patch(x / soil.patchMetres + soil.apart, z / soil.patchMetres), growth = grow.base + capeShare(land, i) * COVER.wild.cape.growth + clamp(hollow, -grow.hollowMost, grow.hollowMost) * grow.hollow + clamp(basin, -grow.basinMost, grow.basinMost) * grow.basin + Math.max(0, Math.log2(Math.max(flow[i] ?? 0, 1)) - grow.streamFrom) * grow.stream
      + wood(x / grow.woodMetres, z / grow.woodMetres) * grow.wood + patch(x / grow.patchMetres, z / grow.patchMetres) * grow.patch + (bx * COVER.sunny[0] + bz * COVER.sunny[1]) / Math.hypot(1, broad) * grow.shade;
    const terrace = terraced(station[i] ?? 0) && (lateral[i] ?? 0) > 0 && (lateral[i] ?? 0) < COVER.terrace;
    rock[i] = bare;
    earth[i] = clamp(smoothstep(...soil.silt, silt[i] ?? 0) + smoothstep(...soil.patch, spots) * soil.share + smoothstep(...soil.worn, worn) * soil.wornShare, 0, 1) * (1 - bare);
    scrub[i] = terrace ? 0 : clamp(Math.max(growth, grow.least) * (1 - bare * grow.onRock) * (1 - smoothstep(...grow.steep, steep) * grow.steepShare) * (1 - townShare(x, z) * grow.town), 0, 1);
  }
  return { relief, rock, earth, scrub };
}
