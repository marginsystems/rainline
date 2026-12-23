import { clamp, lerp, mod, smoothstep } from '../../sim/math.ts';
import { roadLift, STATION } from '../../sim/mirage/course.ts';
import type { Track } from '../../sim/track.ts';
import { headlandHeight, inHeadland, LAND, overWater, terraced, harbourSite, harbourLevel } from '../../src/world/mirage/ground-plan.ts';
import { ROCK_WALL, wallTop } from '../../src/world/mirage/wall.ts';
import { openCoast } from './capes.ts';
import { erode, relax, type Erosion } from './erosion.ts';
import { gradientNoise, ridged, rolling } from '../../src/world/mirage/field-noise.ts';

export const GRID = { half: 1536, coarse: 1025, fine: 2049 } as const;

export const SHAPE = {
  foot: 13,
  corridor: -0.55,
  rock: { from: 15.6, to: 20.4 },
  liftFade: [70, 320],
  seaward: { from: 12.9, shelf: 3.2, shelfFall: 0.24, fall: 1.02, rough: 0.4, roughMetres: 17, crag: 1.7, cragMetres: 5, until: 930, resumes: STATION.shoreFrom + 24 },
  slope: 0.5, slopeMetres: 74,
  rise: 0.27, riseMetres: 420,
  hills: { metres: 210, height: 34, from: 14, to: 130 },
  spurs: { metres: 330, height: 74, from: 40, to: 210, level: 0.42 },
  peaks: { metres: 820, height: 262, from: 170, to: 820, warp: 130, warpMetres: 520, sharpen: 1.3 },
  bay: { x: 8, z: 262, half: 300, spread: 0.72, sway: 74, swayMetres: 260, bank: [-34, 26] },
  town: [[190, -215, 330], [-480, 300, 270], [-300, 400, 240]],
  townCalm: 0.72,
  edge: [1080, 1470],
  terraceTuck: 2.2,
  shoreCliff: 1.6,
  mouth: { reach: 30, hill: [23, 33], toe: { from: [17.5, 24], fall: 0.74, rough: 3.4, roughMetres: 7 } },
  cape: { from: [19, 40], along: [8, 40], brow: 15, reach: [31, 94], grows: [0, 92], spur: { metres: 54, share: 0.34 }, steps: { count: 2, share: 0.115, metres: 47, sway: 0.45 }, cliff: 0.42, shallows: 4, gully: 4 },
  open: { from: [282, 420], run: [46, 130], town: [-490, 300, 150, 178], held: [1, 1.26], skirt: { west: -640, from: [338, 404] } },
} as const;

const COARSE_WEAR: Erosion = { drops: 700000, life: 84, inertia: 0.06, capacity: 5.5, least: 0.012, take: 0.32, settle: 0.26, dry: 0.012, pull: 3.4, radius: 3, seed: 41 };
const FINE_WEAR: Erosion = { drops: 1100000, life: 40, inertia: 0.04, capacity: 3.4, least: 0.01, take: 0.3, settle: 0.3, dry: 0.02, pull: 3, radius: 2, seed: 97 };
const TALUS = { coarse: 2.5, fine: 1.45, rounds: 5 } as const;

export interface Bearings {
  readonly station: Float32Array;
  readonly lateral: Float32Array;
}

export interface Land extends Bearings {
  readonly size: number;
  readonly step: number;
  readonly heights: Float32Array;
  readonly wear: Float32Array;
  readonly silt: Float32Array;
}

export function bearings(track: Track, size: number): Bearings {
  const station = new Float32Array(size * size), lateral = new Float32Array(size * size), step = GRID.half * 2 / (size - 1), { samples } = track, count = samples.length;
  const nearest = (x: number, z: number, from: number, to: number, stride: number): number => {
    let best = Infinity, found = from;
    for (let k = from; k <= to; k += stride) {
      const sample = samples[mod(k, count)];
      if (!sample) continue;
      const away = (sample.x - x) ** 2 + (sample.z - z) ** 2;
      if (away < best) {
        best = away;
        found = k;
      }
    }
    return found;
  };
  const block = 8, held = new Int32Array(Math.ceil(size / block) ** 2), across = Math.ceil(size / block);
  for (let row = 0; row < across; row++) for (let column = 0; column < across; column++) held[row * across + column] = nearest(-GRID.half + (column + 0.5) * block * step, -GRID.half + (row + 0.5) * block * step, 0, count - 1, 4);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const x = -GRID.half + column * step, z = -GRID.half + row * step, seed = held[Math.floor(row / block) * across + Math.floor(column / block)] ?? 0, rough = nearest(x, z, seed - 36, seed + 36, 6), k = nearest(x, z, rough - 6, rough + 6, 1);
    const sample = samples[mod(k, count)];
    if (!sample) continue;
    const dx = x - sample.x, dz = z - sample.z, i = row * size + column;
    station[i] = mod(sample.s + dx * sample.tx + dz * sample.tz, track.length);
    lateral[i] = Math.sign(dx * sample.nx + dz * sample.nz || 1) * Math.hypot(dx, dz);
  }
  return { station, lateral };
}

export function townShare(x: number, z: number): number {
  let share = 0;
  for (const [cx, cz, reach] of SHAPE.town) share = Math.max(share, 1 - smoothstep(0.55, 1.1, Math.hypot(x - cx, z - cz) / reach));
  return share;
}

export function openShare(x: number, z: number, run: number): number {
  const { from, run: clear, town: [tx, tz, wide, deep], held } = SHAPE.open;
  return smoothstep(...from, z) * smoothstep(...clear, run) * smoothstep(...held, Math.hypot((x - tx) / wide, (z - tz) / deep));
}

export function capeShare(station: number, lateral: number): number {
  const { from, along } = SHAPE.cape;
  return inHeadland(station) ? smoothstep(...from, -lateral) * smoothstep(...along, Math.min(station - STATION.tunnelFrom, STATION.tunnelTo - station)) : 0;
}

export function wornCape(height: number, plain: number, share: number): number {
  const { gully } = SHAPE.cape, depth = plain - height;
  return share > 0 && depth > 0 ? lerp(height, plain - gully * (1 - Math.exp(-depth / gully)), share) : height;
}

const carried = (station: number, lateral: number): number => lateral >= SHAPE.rock.to + 1 || lateral <= -LAND.flankReach ? 1 : capeShare(station, lateral);

export function idealLand(track: Track): (x: number, z: number, station: number, lateral: number) => number {
  const coast = openCoast(), hills = rolling(gradientNoise(11), 5), warp = rolling(gradientNoise(23), 3), peaks = ridged(gradientNoise(37), 7), spurs = ridged(gradientNoise(71), 4), sway = rolling(gradientNoise(53), 3), site = harbourSite(track);
  const shoulder = (station: number, out: number, along: number): number => {
    const { brow, reach, grows, spur, steps } = SHAPE.cape, foot = lerp(...reach, smoothstep(...grows, along)) * (1 + hills(station / spur.metres, out / reach[1]) * spur.share), run = Math.max(0, out - brow) / (foot - brow), sway = hills(station / steps.metres + 60, 7) * steps.sway;
    return Math.max(LAND.seabed, lerp(headlandHeight(-brow, station), LAND.seaLevel, run + steps.share * (Math.sin(Math.PI * 2 * steps.count * run + sway) - Math.sin(sway))));
  };
  return (x, z, station, lateral) => {
    if (inHeadland(station) && lateral < LAND.flankReach) {
      const along = Math.min(station - STATION.tunnelFrom, STATION.tunnelTo - station), free = smoothstep(8, 50, along) * smoothstep(0, 30, Math.abs(lateral) - 6);
      const { cape } = SHAPE, wild = capeShare(station, lateral), rough = hills(x / 60, z / 60) * 9 * free, slope = headlandHeight(lateral, station) + rough;
      if (wild <= 0) return slope;
      const top = shoulder(station, -lateral, along) + rough;
      return lerp(slope, coast.washed(x, z, top, cape.cliff, Math.max(LAND.seabed, Math.min(top, LAND.seaLevel) - cape.shallows)), wild);
    }
    const lift = roadLift(station), gap = Math.max(STATION.tunnelFrom - station, station - STATION.tunnelTo), near = clamp(station, STATION.tunnelFrom, STATION.tunnelTo), { mouth } = SHAPE;
    if (lateral < 0) {
      const { seaward } = SHAPE, out = -lateral - seaward.from;
      if (station > seaward.until && station < seaward.resumes) return LAND.seabed;
      if (out < 0) return SHAPE.corridor + lift;
      const steep = seaward.fall + hills(x / seaward.roughMetres, z / seaward.roughMetres) * seaward.rough, crag = hills(x / seaward.cragMetres + 40, z / seaward.cragMetres) * seaward.crag * smoothstep(1, 6, out);
      const bank = Math.max(LAND.seabed, SHAPE.corridor + lift - Math.min(out, seaward.shelf) * seaward.shelfFall - Math.max(0, out - seaward.shelf) * steep + crag);
      if (gap > mouth.reach) return bank;
      const { toe } = mouth, spill = headlandHeight(lateral, near) - gap * toe.fall + hills(x / toe.roughMetres, z / toe.roughMetres) * toe.rough;
      return lerp(bank, Math.max(bank, spill), smoothstep(...toe.from, -lateral));
    }
    const { rock } = SHAPE, run = Math.max(0, lateral - SHAPE.foot), top = wallTop(station), calm = 1 - townShare(x, z) * SHAPE.townCalm;
    if (lateral < rock.from) return lerp(SHAPE.corridor + lift, LAND.seabed, overWater(station));
    const lip = lerp(SHAPE.corridor, top - ROCK_WALL.lip, smoothstep(rock.from, rock.to, lateral));
    const up = Math.min(Math.max(0, lateral - rock.to), SHAPE.slopeMetres) * SHAPE.slope + clamp(run - SHAPE.slopeMetres, 0, SHAPE.riseMetres) * SHAPE.rise;
    const roll = hills(x / SHAPE.hills.metres, z / SHAPE.hills.metres) * SHAPE.hills.height * smoothstep(SHAPE.hills.from, SHAPE.hills.to, run) * calm;
    const spur = (spurs(x / SHAPE.spurs.metres, z / SHAPE.spurs.metres) - SHAPE.spurs.level) * SHAPE.spurs.height * smoothstep(SHAPE.spurs.from, SHAPE.spurs.to, run) * calm;
    const wx = x + warp(x / SHAPE.peaks.warpMetres, z / SHAPE.peaks.warpMetres) * SHAPE.peaks.warp, wz = z + warp(x / SHAPE.peaks.warpMetres + 9, z / SHAPE.peaks.warpMetres - 4) * SHAPE.peaks.warp;
    const high = peaks(wx / SHAPE.peaks.metres, wz / SHAPE.peaks.metres) ** SHAPE.peaks.sharpen * SHAPE.peaks.height * smoothstep(SHAPE.peaks.from, SHAPE.peaks.to, run) * calm;
    const { bay } = SHAPE, shore = Math.abs(x - bay.x) - bay.half - Math.max(0, z - bay.z) * bay.spread + sway(x / bay.swayMetres, z / bay.swayMetres) * bay.sway * smoothstep(20, 140, run);
    const sea = Math.max(overWater(station) * (1 - smoothstep(40, 120, run)), z > bay.z ? 1 - smoothstep(...bay.bank, shore) : 0), edge = smoothstep(SHAPE.edge[0], SHAPE.edge[1], Math.hypot(x, z));
    const tuck = terraced(station) ? SHAPE.terraceTuck * (1 - smoothstep(44, 58, lateral)) : 0;
    const land = Math.min(lift * (1 - smoothstep(...SHAPE.liftFade, run)) + Math.max(lip + up + roll + spur + high, Math.min(lip + up, top + up * 0.4)) - tuck, harbourLevel(site(x, z)));
    const dry = lerp(land, LAND.seabed, edge), cut = lerp(dry, LAND.seabed, Math.min(1, sea * SHAPE.shoreCliff)), open = openShare(x, z, run), { skirt } = SHAPE.open, beside = x > skirt.west && x < bay.x - bay.half ? smoothstep(...skirt.from, z) : 0;
    const closed = beside > 0 ? lerp(cut, coast.washed(x, z, Math.min(dry, coast.skirt(x, z))), beside) : cut;
    if (open > 0) return lerp(closed, coast.height(x, z, dry, shore / Math.hypot(1, bay.spread)), open);
    return gap < mouth.reach ? lerp(closed, headlandHeight(lateral, near), smoothstep(...mouth.hill, lateral) * (1 - smoothstep(0, mouth.reach, gap)) * (1 - smoothstep(LAND.flankReach, LAND.flankReach * 2, lateral))) : closed;
  };
}

export function shapeLand(track: Track): Land {
  const ideal = idealLand(track);
  const build = (size: number, from: Land | null): Land => {
    const { station, lateral } = bearings(track, size), step = GRID.half * 2 / (size - 1), heights = new Float32Array(size * size), planned = new Float32Array(size * size), held = new Uint8Array(size * size);
    for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
      const i = row * size + column, x = -GRID.half + column * step, z = -GRID.half + row * step, s = station[i] ?? 0, l = lateral[i] ?? 0, plain = ideal(x, z, s, l), share = from ? carried(s, l) : 0;
      planned[i] = plain;
      heights[i] = from && share > 0 ? lerp(plain, Math.min(cubic(from.heights, from.size, column / 2, row / 2), plain + 30), share) : plain;
      const cape = inHeadland(s) && l < LAND.flankReach;
      held[i] = row < 12 || column < 12 || row > size - 13 || column > size - 13 || !cape && l < SHAPE.rock.to + 1.5 || plain < -16 || (cape && Math.abs(l) < 24 && Math.min(s - STATION.tunnelFrom, STATION.tunnelTo - s) < 30) || (terraced(s) && l < 60 && l > 0) ? 1 : 0;
    }
    const pinned = heights.slice(), worn = erode(heights, size, held, from ? FINE_WEAR : COARSE_WEAR);
    relax(heights, size, held, from ? TALUS.fine : TALUS.coarse, TALUS.rounds);
    held.forEach((on, i) => {
      if (from && on) heights[i] = pinned[i] ?? 0;
      else heights[i] = wornCape(heights[i] ?? 0, planned[i] ?? 0, capeShare(station[i] ?? 0, lateral[i] ?? 0));
    });
    return { size, step, heights, station, lateral, ...worn };
  };
  return build(GRID.fine, build(GRID.coarse, null));
}

function cubic(values: Float32Array, size: number, x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, clip = (k: number): number => clamp(k, 0, size - 1);
  const curve = (a: number, b: number, c: number, d: number, t: number): number => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const row = (k: number): number => {
    const at = (n: number): number => values[clip(iz + k) * size + clip(ix + n)] ?? 0;
    return curve(at(-1), at(0), at(1), at(2), fx);
  };
  return fx === 0 && fz === 0 ? values[iz * size + ix] ?? 0 : curve(row(-1), row(0), row(1), row(2), fz);
}
