import { mod } from '../../../sim/math.ts';
import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { coarseLocator } from './ground-plan.ts';

type Spot = readonly [x: number, y: number, z: number, scale: number];

interface TownGrowth {
  readonly kind: string;
  readonly sunk: number;
  readonly spots: readonly Spot[];
}

export const TOWN_PLANTS: { readonly turn: number; readonly seed: number; readonly growths: readonly TownGrowth[] } = {
  turn: 2.4,
  seed: 0.618,
  growths: [
    {
      kind: 'cypress', sunk: 0.4, spots: [
        [-388.5, 42.6, 328.5, 0.99], [-387, 43.5, 327, 1.23], [-397.5, 46.6, 331.5, 1], [-399, 45.3, 330, 0.99], [-501, 76.5, 396, 0.82],
        [-480, 65.1, 378, 0.98], [-501, 76.5, 393, 0.77], [-504, 76.9, 396, 1.04], [-492, 70.5, 390, 1.23], [-495, 71.9, 393, 0.89],
        [-483, 69, 375, 0.89], [-483, 56.9, 297, 0.9], [-474, 52.6, 288, 0.96], [-471, 51, 285, 0.97], [-402, 14.2, 217.5, 0.66],
        [-484.5, 56.5, 295.5, 1.16], [-504, 60.2, 300, 0.82], [-510, 64.5, 300, 1.17], [-417, 14.5, 195, 0.79], [-432, 16.5, 162, 0.75],
        [-537, 59.1, 210, 1.01], [-535.5, 58.8, 208.5, 1], [-516, 47.7, 195, 0.83], [-516, 46.4, 192, 1.01], [-528, 56.4, 195, 1.21],
        [-526.5, 56.2, 193.5, 0.86], [-504, 40.6, 180, 0.85], [-501, 39.3, 177, 1.24], [-517.5, 52.4, 181.5, 1.01], [-519, 50.6, 180, 1.11],
        [-442.5, 15.2, 133.5, 0.78], [-499.5, 32.1, 127.5, 1.01], [-498, 32.1, 124.5, 1.02], [-450, 18.1, 108, 0.78], [-528, 43.5, 120, 1.2],
        [-517.5, 37.2, 118.5, 0.94], [-516, 36.3, 117, 1.18], [-526.5, 42.3, 118.5, 0.85],
      ],
    },
    {
      kind: 'olive', sunk: 0.3, spots: [
        [-345, 8.2, 255, 1.03], [-402, 12.6, 210, 0.76], [-447, 17.2, 117, 0.94],
      ],
    },
    {
      kind: 'scrub', sunk: 0.25, spots: [
        [-375, 12, 243, 1.84], [-379.5, 13.3, 250.5, 1.41], [-375, 10.1, 237, 1.84], [-385.5, 15.6, 250.5, 1.3], [-381, 14.2, 243, 1.58],
        [-381, 12.5, 237, 1.19], [-385.5, 15.2, 240, 1.73], [-385.5, 12.9, 232.5, 1.12], [-409.5, 17, 219, 1.33], [-406.5, 15.4, 214.5, 1.19],
        [-412.5, 17.8, 214.5, 1.44], [-418.5, 19.4, 214.5, 1.6], [-412.5, 15.9, 208.5, 1.54], [-424.5, 21, 214.5, 1.35], [-411, 13.3, 201, 1.75],
        [-417, 17, 204, 1.53], [-420, 15.6, 196.5, 1.33], [-417, 14.8, 192, 1.54], [-427.5, 19.3, 196.5, 1.19], [-423, 17.4, 192, 1.48],
        [-427.5, 17.7, 189, 1.36], [-423, 15.4, 186, 1.82], [-427.5, 16.9, 183, 1.48], [-426, 16.2, 177, 1.43], [-444, 17.8, 148.5, 1.42],
        [-448.5, 19.5, 144, 1.56], [-451.5, 18.9, 136.5, 1.63], [-453, 20.1, 130.5, 1.55], [-447, 16.1, 126, 1.42], [-457.5, 21.5, 127.5, 1.84],
        [-451.5, 18.6, 123, 1.4], [-457.5, 20.3, 121.5, 1.73], [-454.5, 20.3, 117, 1.21], [-459, 22.4, 114, 1.54], [-451.5, 17.5, 112.5, 1.35],
        [-456, 19.9, 108, 1.55], [-462, 23.3, 108, 1.14], [-450, 18.3, 105, 1.71],
      ],
    },
  ],
};

export function townPlants(track: Track, names: readonly string[]): Float32Array {
  const { turn, seed, growths } = TOWN_PLANTS, locate = coarseLocator(track), wide = Object.keys(PLANT_ROW).length;
  return Float32Array.from(growths.flatMap(({ kind, sunk, spots }) => {
    const pieces = names.flatMap((name, piece) => (name.split('-')[0] === kind ? [piece] : []));
    if (pieces.length === 0) return [];
    return spots.flatMap(([x, y, z, scale], i) => {
      const row = new Array<number>(wide).fill(0);
      row[PLANT_ROW.piece] = pieces[i % pieces.length] ?? 0;
      row[PLANT_ROW.x] = x;
      row[PLANT_ROW.y] = y - sunk;
      row[PLANT_ROW.z] = z;
      row[PLANT_ROW.yaw] = i * turn;
      row[PLANT_ROW.scale] = scale;
      row[PLANT_ROW.station] = mod(locate(x, z).station, COURSE_METRES);
      row[PLANT_ROW.seed] = (i * seed) % 1;
      return row;
    });
  }));
}

export function withTownPlants(track: Track, dress: Dress): Dress {
  const extra = townPlants(track, dress.note.plants), plants = new Float32Array(dress.plants.length + extra.length);
  plants.set(dress.plants);
  plants.set(extra, dress.plants.length);
  return { ...dress, plants };
}
