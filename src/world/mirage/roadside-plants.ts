import { mod } from '../../../sim/math.ts';
import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { COAT } from './flora-coat.ts';
import { terraced } from './ground-plan.ts';
import { tileAt } from './place.ts';
import { footing, ROADSIDE } from './roadside-plan.ts';

export interface EdgeBank {
  readonly kinds: readonly string[];
  readonly spans: readonly (readonly [number, number])[];
  readonly each: number;
  readonly lateral: readonly [number, number];
  readonly scale: readonly [number, number];
  readonly fall: number;
}

const LAP = COURSE_METRES, whole = [ROADSIDE.span] as const, walled = [[ROADSIDE.span[0], 2258], [2474, LAP + 116]] as const;

export const EDGE_PLANTS = {
  seed: 71,
  clump: { metres: 17, least: 0.35 },
  sunk: 0.03,
  quiet: { kind: [0.5, 0.71], bright: [0.04, 0.56], grains: 997 },
  banks: [
    { kinds: ['grass'], spans: whole, each: 0.42, lateral: [11.15, 12.35], scale: [0.3, 0.72], fall: 0 },
    { kinds: ['straw'], spans: whole, each: 1.7, lateral: [10.98, 12.3], scale: [0.8, 1.6], fall: 0 },
    { kinds: ['grass'], spans: whole, each: 0.36, lateral: [12.5, 14.5], scale: [0.5, 1.1], fall: 0 },
    { kinds: ['burchell'], spans: whole, each: 5, lateral: [12.75, 14.4], scale: [0.4, 0.8], fall: 0 },
    { kinds: ['scrub', 'burchell'], spans: whole, each: 4.8, lateral: [13.5, 14.8], scale: [0.45, 0.95], fall: 0 },
    { kinds: ['grass'], spans: whole, each: 0.5, lateral: [-12.2, -11.55], scale: [0.26, 0.6], fall: 0 },
    { kinds: ['straw'], spans: whole, each: 1.5, lateral: [-12.2, -11.3], scale: [0.9, 1.7], fall: 0 },
    { kinds: ['scrub', 'lucida', 'burchell'], spans: walled, each: 2.7, lateral: [-15.4, -13.35], scale: [0.85, 1.35], fall: 0.42 },
    { kinds: ['grass'], spans: walled, each: 0.8, lateral: [-13.6, -13.05], scale: [1.1, 1.7], fall: 0.42 },
  ] as readonly EdgeBank[],
} as const;

export const SHADE_TREES = {
  kind: 'umbrella',
  sunk: 0.35,
  fall: 0.42,
  turn: 2.4,
  spots: [
    [41, -14.9, 0.86], [49.5, -15.4, 0.98], [93, -15.2, 1.02], [101.5, -14.6, 0.84], [131, -15, 0.95], [139.5, -15.5, 0.8], [190, -14.8, 0.92], [216, -15.3, 1], [224.5, -14.7, 0.82], [248, -15.1, 0.9], [277, -14.7, 0.96], [284.5, -15.4, 0.8], [309, -15, 0.9],
    [2391, -14.9, 0.9], [2399, -15.4, 0.8], [2428, -15, 1], [2471, -14.8, 0.88], [2479, -15.5, 0.96], [2519, -15.2, 0.92], [2556, -14.8, 0.9], [2564, -15.3, 1],
  ] as readonly (readonly [station: number, lateral: number, scale: number])[],
} as const;

const lies = (value: number, [from, to]: readonly [number, number]): boolean => value > from && value < to;
const QUIET = Array.from({ length: EDGE_PLANTS.quiet.grains }, (_, i) => (i + 0.5) / EDGE_PLANTS.quiet.grains).filter((seed) => lies(seed * COAT.lots[0] % 1, EDGE_PLANTS.quiet.kind) && lies(seed * COAT.lots[1] % 1, EDGE_PLANTS.quiet.bright));

export const quietSeed = (random: Random): number => QUIET[Math.floor(random() * QUIET.length)] ?? 0;

export const seaFall = (lateral: number, fall: number): number => -fall * Math.max(0, -lateral - ROADSIDE.paved);

export function edgePlants(track: Track, names: readonly string[]): Float32Array {
  const random = seededRandom(EDGE_PLANTS.seed), wide = Object.keys(PLANT_ROW).length, rows: number[] = [], { clump } = EDGE_PLANTS;
  for (const { kinds, spans, each, lateral: [low, high], scale, fall } of EDGE_PLANTS.banks) {
    const pieces = names.flatMap((name, piece) => kinds.includes(name.split('-')[0] ?? '') ? [piece] : []);
    if (pieces.length === 0) continue;
    for (const [from, to] of spans) for (let station: number = from; station < to; station += each * between(random, 0.35, 1.65)) {
      const lateral = between(random, low, high), piece = pieces[Math.floor(random() * pieces.length)] ?? 0, lush = 0.5 + 0.5 * Math.sin(station / clump.metres + low) * Math.sin(station / (clump.metres * 0.37) + high), kept = random() < clump.least + (1 - clump.least) * lush;
      const size = between(random, scale[0], scale[1]) * (0.8 + 0.3 * lush), turn = random() * Math.PI * 2, seed = quietSeed(random), lean = (random() - 0.5) * 0.2;
      if (!kept || terraced(mod(station, LAP)) && lateral > ROADSIDE.paved) continue;
      const spot = tileAt(track, { station, lateral, y: footing(station, lateral) + seaFall(lateral, fall) - EDGE_PLANTS.sunk, size: [1, 1, 1] }), row = new Array<number>(wide).fill(0);
      row[PLANT_ROW.piece] = piece;
      row[PLANT_ROW.x] = spot.x;
      row[PLANT_ROW.y] = spot.y;
      row[PLANT_ROW.z] = spot.z;
      row[PLANT_ROW.yaw] = turn;
      row[PLANT_ROW.lean] = lean;
      row[PLANT_ROW.scale] = size;
      row[PLANT_ROW.station] = mod(station, LAP);
      row[PLANT_ROW.seed] = seed;
      rows.push(...row);
    }
  }
  return Float32Array.from(rows);
}

export function shadeTrees(track: Track, names: readonly string[]): Float32Array {
  const { kind, sunk, fall, turn, spots } = SHADE_TREES, wide = Object.keys(PLANT_ROW).length, pieces = names.flatMap((name, piece) => name.split('-')[0] === kind ? [piece] : []);
  if (pieces.length === 0) return new Float32Array(0);
  return Float32Array.from(spots.flatMap(([station, lateral, scale], i) => {
    const spot = tileAt(track, { station, lateral, y: footing(station, lateral) + seaFall(lateral, fall) - sunk, size: [1, 1, 1] }), row = new Array<number>(wide).fill(0);
    row[PLANT_ROW.piece] = pieces[i % pieces.length] ?? 0;
    row[PLANT_ROW.x] = spot.x;
    row[PLANT_ROW.y] = spot.y;
    row[PLANT_ROW.z] = spot.z;
    row[PLANT_ROW.yaw] = i * turn;
    row[PLANT_ROW.scale] = scale;
    row[PLANT_ROW.station] = station;
    row[PLANT_ROW.seed] = i / spots.length;
    return row;
  }));
}

export function withEdgePlants(track: Track, dress: Dress): Dress {
  const extra = Float32Array.from([...edgePlants(track, dress.note.plants), ...shadeTrees(track, dress.note.plants)]), plants = new Float32Array(dress.plants.length + extra.length);
  plants.set(dress.plants);
  plants.set(extra, dress.plants.length);
  return { ...dress, plants };
}
