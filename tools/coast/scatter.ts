import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clamp, lerp, mod, smoothstep } from '../../sim/math.ts';
import { roadLift, STATION } from '../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../sim/track.ts';
import { PLANT_ROW, POLE_ROW } from '../../src/world/mirage/dress.ts';
import { gradientNoise, rolling } from '../../src/world/mirage/field-noise.ts';
import { inHeadland, LAND, terraced, vergeHeight } from '../../src/world/mirage/ground-plan.ts';
import { terraceEdge, VINEYARD } from '../../src/world/mirage/vineyard.ts';
import { walled } from '../../src/world/mirage/wall.ts';
import { between, seededRandom } from '../../src/world/random.ts';
import { MASK } from './build-note.ts';
import { GRID, townShare } from './land.ts';

type Mix = readonly (readonly [string, number])[];

const LAP = 2595.64;

export const PLANTS = {
  hill: { step: 2.9, near: 150, far: 820, from: 18.4, terraceFrom: 51, room: 1.6, dense: 0.94, thin: 0.32, thinner: 0.06, follow: [0.14, 1.26], floor: LAND.seaLevel + 1.5 },
  hillMix: [['grass', 5], ['scrub', 4], ['lucida', 3], ['burchell', 4], ['didelta', 1.4], ['rooibos', 2.4], ['agave', 0.5], ['bougain', 0.12]] as Mix,
  farMix: [['scrub', 4], ['lucida', 2], ['burchell', 4], ['olive', 1.4]] as Mix,
  trees: { step: 9.5, from: 19.5, room: 3.4, near: 170, share: [0.68, 0.36], grove: 74, thick: [0.5, 0.98], damp: 0.8, lone: 0.012, town: 0.5, mix: [['umbrella', 5], ['cypress', 3.4], ['olive', 3.2]] as Mix, townMix: [['cypress', 5], ['umbrella', 3], ['olive', 1.4], ['bougain', 1.6]] as Mix },
  spill: { every: 15, share: 0.6, lateral: 13.2, sunk: 0.02 },
  sizes: { lucida: [0.9, 2.1], burchell: [0.7, 1.6], didelta: [0.7, 1.3], rooibos: [1.6, 3.2], straw: [1.9, 3.7], grass: [0.62, 1.2], scrub: [0.6, 1.1], umbrella: [0.5, 1.28], cypress: [0.58, 1.5], olive: [0.62, 1.4], vine: [1, 1], bougain: [0.9, 1.35], agave: [0.9, 1.8] } as Readonly<Record<string, readonly [number, number]>>,
  crest: { every: 1.1, share: 0.85, lateral: [16.6, 21], mix: [['grass', 9], ['scrub', 2.4], ['lucida', 2.4], ['rooibos', 3], ['didelta', 2], ['burchell', 2], ['agave', 1.6], ['bougain', 0.5]] as Mix },
  verge: { every: 0.36, share: 0.95, wall: 12.75, laterals: [[11.3, 12.7], [12.5, 14.2], [13.9, 15.7], [-12.25, -11.5], [-14.4, -12.95]], mix: [['grass', 9], ['straw', 3], ['rooibos', 0.3], ['agave', 0.12]] as Mix },
  vines: { every: 1.2, share: 0.92, along: 0.55, scale: [0.66, 0.98], mix: [['vine', 1]] as Mix },
  shore: { every: 0.55, share: 0.85, lateral: [-42, -14.4], mix: [['grass', 4], ['scrub', 3], ['lucida', 3], ['burchell', 3], ['didelta', 1.2], ['olive', 0.7], ['umbrella', 0.32], ['agave', 1.6], ['rooibos', 1.4]] as Mix },
  spans: [[1874, LAP + STATION.tunnelFrom - 6], [STATION.tunnelTo + 6, 925]],
} as const;

const UPRIGHT: ReadonlySet<string> = new Set(['umbrella', 'cypress', 'olive', 'vine', 'bougain', 'agave']);

export interface Ground {
  height(x: number, z: number): number;
  at(name: 'station' | 'lateral', x: number, z: number): number;
  mask(x: number, z: number, channel: number): number;
}

export function openGround(folder: string): Ground {
  const read = (name: string): Float32Array => {
    const bytes = readFileSync(join(folder, `${name}.f32`));
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  };
  const heights = read('ground'), bearing = { station: read('station'), lateral: read('lateral') }, mask = readFileSync(join(folder, 'land-mask.u8')), size = GRID.fine, step = GRID.half * 2 / (size - 1);
  const nearest = (x: number, z: number): number => clamp(Math.round((z + GRID.half) / step), 0, size - 1) * size + clamp(Math.round((x + GRID.half) / step), 0, size - 1);
  return {
    height(x, z) {
      const fx = clamp((x + GRID.half) / step, 0, size - 1.001), fz = clamp((z + GRID.half) / step, 0, size - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), at = (dx: number, dz: number): number => heights[(iz + dz) * size + ix + dx] ?? 0;
      return lerp(lerp(at(0, 0), at(1, 0), fx - ix), lerp(at(0, 1), at(1, 1), fx - ix), fz - iz);
    },
    at: (name, x, z) => bearing[name][nearest(x, z)] ?? 0,
    mask(x, z, channel) {
      const column = clamp(Math.floor((x + GRID.half) / (GRID.half * 2) * MASK.size), 0, MASK.size - 1), row = clamp(Math.floor((z + GRID.half) / (GRID.half * 2) * MASK.size), 0, MASK.size - 1);
      return (mask[(row * MASK.size + column) * 3 + channel] ?? 0) / 255;
    },
  };
}

export function scatterPlants(track: Track, ground: Ground, variants: Readonly<Record<string, readonly string[]>>, taken: (x: number, z: number, room: number) => boolean): { readonly names: string[]; readonly rows: Float32Array } {
  const random = seededRandom(2207), names = Object.entries(variants).flatMap(([name, ends]) => ends.map((end) => `${name}-${end}`)), rows: number[] = [], clumps = rolling(gradientNoise(311), 3);
  const choose = (mix: Mix): string => {
    let left = random() * mix.reduce((sum, [, share]) => sum + share, 0);
    for (const [name, share] of mix) if ((left -= share) <= 0) return name;
    return mix[0]?.[0] ?? 'lucida';
  };
  const plant = (name: string, x: number, y: number, z: number, station: number, gain = 1, turned: number | null = null): void => {
    const ends = variants[name] ?? ['a'], full = `${name}-${turned === null ? ends[Math.floor((name === 'straw' ? random() ** 0.6 : random() ** 1.3) * ends.length)] ?? 'a' : ends.at(-1) ?? 'a'}`, row = new Array<number>(Object.keys(PLANT_ROW).length).fill(0), [low = 1, high = 1] = PLANTS.sizes[name] ?? [];
    row[PLANT_ROW.piece] = names.indexOf(full);
    row[PLANT_ROW.x] = x;
    row[PLANT_ROW.y] = y;
    row[PLANT_ROW.z] = z;
    row[PLANT_ROW.yaw] = turned ?? random() * Math.PI * 2;
    row[PLANT_ROW.lean] = random() * (UPRIGHT.has(name) ? 0.05 : 0.16);
    row[PLANT_ROW.scale] = between(random, low, high) * gain;
    row[PLANT_ROW.station] = station;
    row[PLANT_ROW.seed] = random();
    rows.push(...row);
  };
  const { hill } = PLANTS;
  for (let z = -GRID.half + 20; z < GRID.half - 20; z += hill.step) for (let x = -GRID.half + 20; x < GRID.half - 20; x += hill.step) {
    const px = x + (random() - 0.5) * hill.step, pz = z + (random() - 0.5) * hill.step, luck = random(), lateral = ground.at('lateral', px, pz);
    if (lateral > hill.far || lateral < -46) continue;
    const station = ground.at('station', px, pz), cape = inHeadland(station) && Math.abs(lateral) < LAND.flankReach + 20, along = Math.min(Math.abs(station - STATION.tunnelFrom), Math.abs(station - STATION.tunnelTo));
    if (cape ? along < 5 && Math.abs(lateral) < 16 : lateral < (terraced(station) ? hill.terraceFrom : hill.from)) continue;
    const y = ground.height(px, pz);
    if (y < hill.floor || taken(px, pz, hill.room)) continue;
    const away = Math.abs(lateral), scrub = ground.mask(px, pz, 2), clump = clamp(0.5 + clumps(px / 26, pz / 26) * 1.5, 0, 1);
    const density = (away < hill.near ? lerp(hill.dense, hill.thin, smoothstep(20, hill.near, away)) : lerp(hill.thin, hill.thinner, smoothstep(hill.near, hill.far, away))) * lerp(...hill.follow, scrub) * lerp(0.2, 1.6, clump) * (1 - townShare(px, pz) * 0.55);
    if (luck > density) continue;
    plant(choose(away < hill.near ? PLANTS.hillMix : PLANTS.farMix), px, y - 0.08, pz, station, away < hill.near ? 1 : 1.25);
  }
  const { trees, spill } = PLANTS;
  for (let z = -GRID.half + 20; z < GRID.half - 20; z += trees.step) for (let x = -GRID.half + 20; x < GRID.half - 20; x += trees.step) {
    const px = x + (random() - 0.5) * trees.step, pz = z + (random() - 0.5) * trees.step, luck = random(), lateral = ground.at('lateral', px, pz), station = ground.at('station', px, pz), town = townShare(px, pz);
    if (lateral > hill.far || lateral < (terraced(station) ? hill.terraceFrom : trees.from) || inHeadland(station) && Math.abs(lateral) < 26) continue;
    const y = ground.height(px, pz), damp = ground.mask(px, pz, 2) * (1 - ground.mask(px, pz, 0)), grove = smoothstep(...trees.thick, 0.5 + clumps(px / trees.grove + 50, pz / trees.grove) * 1.5 + (damp - 0.5) * trees.damp);
    if (y < hill.floor || taken(px, pz, trees.room)) continue;
    if (luck < lerp(lerp(trees.share[0], trees.share[1], smoothstep(40, trees.near, lateral)) * grove + trees.lone, trees.town, town)) plant(choose(town > 0.3 ? trees.townMix : trees.mix), px, y - 0.12, pz, station);
  }
  for (let station: number = LAND.terracesFrom + 4; station < LAND.terracesTo - 3; station += spill.every * between(random, 0.6, 1.4)) {
    const frame = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
    if (random() < spill.share) plant('bougain', frame.x + frame.nx * spill.lateral, LAND.terraceTop + roadLift(station) - spill.sunk, frame.z + frame.nz * spill.lateral, station, 0.9, Math.atan2(-frame.nx, -frame.nz));
  }
  const { vines } = PLANTS;
  for (let step = 0; step < VINEYARD.steps; step++) for (let station: number = LAND.terracesFrom; station < LAND.terracesTo; station += vines.every) {
    const edge = terraceEdge(station, step), next = terraceEdge(station, step + 1), frame = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), lateral = lerp(edge.lateral + VINEYARD.faceLean, next.lateral, vines.along) + (random() - 0.5) * 0.3;
    if (random() < vines.share) plant(choose(vines.mix), frame.x + frame.nx * lateral, edge.y + VINEYARD.rise + roadLift(station) - 0.05, frame.z + frame.nz * lateral, station, between(random, ...vines.scale));
  }
  const at = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, stand = (name: string, station: number, lateral: number, lift: number | null): void => {
    const on = mod(station, track.length), frame = frameAlong(track, on, { ...at }), x = frame.x + frame.nx * lateral, z = frame.z + frame.nz * lateral;
    plant(name, x, lift === null ? ground.height(x, z) - 0.06 : lift + roadLift(on), z, on);
  };
  for (const [from, to] of PLANTS.spans) {
    for (let station = from; station < to; station += PLANTS.crest.every) if (random() < PLANTS.crest.share && walled(mod(station, LAP))) stand(choose(PLANTS.crest.mix), station, between(random, ...PLANTS.crest.lateral), null);
    for (let station = from; station < to; station += PLANTS.shore.every) if (random() < PLANTS.shore.share) {
      const lateral = between(random, ...PLANTS.shore.lateral), spot = frameAlong(track, mod(station, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
      if (ground.height(spot.x + spot.nx * lateral, spot.z + spot.nz * lateral) > LAND.seaLevel + 1) stand(choose(PLANTS.shore.mix), station, lateral, null);
    }
    for (let station = from; station < to; station += PLANTS.verge.every) for (const [low, high] of PLANTS.verge.laterals) {
      const lateral = between(random, low, high), on = station + random() * PLANTS.verge.every, thick = clamp(0.7 + clumps(station / 9, low) * 1.7, 0.12, 1) * (low > 0 && low < 12 ? 0.55 : 1);
      if (random() < PLANTS.verge.share * thick && !(lateral > PLANTS.verge.wall && terraced(mod(on, LAP)))) stand(choose(PLANTS.verge.mix), on, lateral, low < -12.9 ? -0.05 : lateral > 0 ? vergeHeight(lateral) - 0.03 : 0.02);
    }
  }
  return { names, rows: Float32Array.from(rows) };
}

export const LINE = { every: 37, from: 1888, until: LAP + STATION.tunnelFrom - 26, walled: 17.6, terraced: 14.5, sunk: 0.35, lean: 0.075 } as const;

export function standPoles(track: Track, ground: Ground): Float32Array {
  const random = seededRandom(88), rows: number[] = [];
  for (let station: number = LINE.from; station < LINE.until; station += LINE.every * between(random, 0.94, 1.06)) {
    const on = mod(station, track.length), steps = terraced(on), lateral = steps ? LINE.terraced : LINE.walled, frame = frameAlong(track, on, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), x = frame.x + frame.nx * lateral, z = frame.z + frame.nz * lateral, row = new Array<number>(Object.keys(POLE_ROW).length).fill(0);
    row[POLE_ROW.piece] = random() < 0.72 ? 0 : 1;
    row[POLE_ROW.x] = x;
    row[POLE_ROW.y] = (steps ? LAND.terraceTop + roadLift(on) : ground.height(x, z)) - LINE.sunk;
    row[POLE_ROW.z] = z;
    row[POLE_ROW.yaw] = Math.atan2(-frame.nz, frame.nx);
    row[POLE_ROW.lean] = (random() - 0.5) * LINE.lean * 2;
    rows.push(...row);
  }
  return Float32Array.from(rows);
}
