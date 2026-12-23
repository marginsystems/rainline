import { mod } from '../../../sim/math.ts';
import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { between, seededRandom } from '../random.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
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
  banks: [
    { kinds: ['grass'], spans: whole, each: 0.42, lateral: [11.15, 12.35], scale: [0.3, 0.72], fall: 0 },
    { kinds: ['straw'], spans: whole, each: 0.5, lateral: [10.98, 12.3], scale: [1.1, 2.2], fall: 0 },
    { kinds: ['grass'], spans: whole, each: 0.36, lateral: [12.5, 14.5], scale: [0.55, 1.2], fall: 0 },
    { kinds: ['rooibos', 'didelta'], spans: whole, each: 2.3, lateral: [12.75, 14.4], scale: [0.8, 1.5], fall: 0 },
    { kinds: ['scrub', 'lucida', 'burchell'], spans: whole, each: 5.2, lateral: [13.5, 14.8], scale: [0.5, 0.95], fall: 0 },
    { kinds: ['grass'], spans: whole, each: 0.5, lateral: [-12.2, -11.55], scale: [0.26, 0.6], fall: 0 },
    { kinds: ['straw'], spans: whole, each: 0.55, lateral: [-12.2, -11.3], scale: [1, 1.9], fall: 0 },
    { kinds: ['scrub', 'lucida', 'burchell'], spans: walled, each: 2.7, lateral: [-15.4, -13.35], scale: [0.85, 1.35], fall: 0.42 },
    { kinds: ['grass'], spans: walled, each: 0.8, lateral: [-13.6, -13.05], scale: [1.1, 1.7], fall: 0.42 },
  ] as readonly EdgeBank[],
} as const;

export const seaFall = (lateral: number, fall: number): number => -fall * Math.max(0, -lateral - ROADSIDE.paved);

export function edgePlants(track: Track, names: readonly string[]): Float32Array {
  const random = seededRandom(EDGE_PLANTS.seed), wide = Object.keys(PLANT_ROW).length, rows: number[] = [], { clump } = EDGE_PLANTS;
  for (const { kinds, spans, each, lateral: [low, high], scale, fall } of EDGE_PLANTS.banks) {
    const pieces = names.flatMap((name, piece) => kinds.includes(name.split('-')[0] ?? '') ? [piece] : []);
    if (pieces.length === 0) continue;
    for (const [from, to] of spans) for (let station: number = from; station < to; station += each * between(random, 0.35, 1.65)) {
      const lateral = between(random, low, high), piece = pieces[Math.floor(random() * pieces.length)] ?? 0, lush = 0.5 + 0.5 * Math.sin(station / clump.metres + low) * Math.sin(station / (clump.metres * 0.37) + high), kept = random() < clump.least + (1 - clump.least) * lush;
      const size = between(random, scale[0], scale[1]) * (0.8 + 0.3 * lush), turn = random() * Math.PI * 2, seed = random(), lean = (random() - 0.5) * 0.2;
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

export function withEdgePlants(track: Track, dress: Dress): Dress {
  const extra = edgePlants(track, dress.note.plants), plants = new Float32Array(dress.plants.length + extra.length);
  plants.set(dress.plants);
  plants.set(extra, dress.plants.length);
  return { ...dress, plants };
}
