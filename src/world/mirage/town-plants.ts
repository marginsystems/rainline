import { mod } from '../../../sim/math.ts';
import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { POT } from './flora-pot.ts';
import { coarseLocator } from './ground-plan.ts';
import { harbourPlace, quayTop } from './harbour.ts';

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
        [-388.5, 42.6, 328.5, 0.99], [-387, 43.5, 327, 1.23], [-397.5, 46.6, 331.5, 1], [-399, 45.3, 330, 0.99], [-501, 76.5, 396, 0.82], [-480, 65.1, 378, 0.98], [-501, 76.5, 393, 0.77], [-492, 70.5, 390, 1.23],
        [-495, 71.9, 393, 0.89], [-483, 69, 375, 0.89], [-483, 56.9, 297, 0.9], [-474, 52.6, 288, 0.96], [-471, 51, 285, 0.97], [-402, 14.2, 217.5, 0.66], [-484.5, 56.5, 295.5, 1.16], [-504, 60.2, 300, 0.82],
        [-510, 64.5, 300, 1.17], [-417, 14.5, 195, 0.79], [-432, 16.5, 162, 0.75], [-537, 59.1, 210, 1.01], [-535.5, 58.8, 208.5, 1], [-516, 47.7, 195, 0.83], [-516, 46.4, 192, 1.01], [-528, 56.4, 195, 1.21],
        [-526.5, 56.2, 193.5, 0.86], [-504, 40.6, 180, 0.85], [-501, 39.3, 177, 1.24], [-517.5, 52.4, 181.5, 1.01], [-519, 50.6, 180, 1.11], [-442.5, 15.2, 133.5, 0.78], [-499.5, 32.1, 127.5, 1.01], [-498, 32.1, 124.5, 1.02],
        [-450, 18.1, 108, 0.78], [-528, 43.5, 120, 1.2], [-517.5, 37.2, 118.5, 0.94], [-516, 36.3, 117, 1.18], [-526.5, 42.3, 118.5, 0.85], [-4.5, 24.9, -331.5, 1.11], [3, 30.4, -348, 0.9], [18, 38.1, -360, 1.06],
        [12, 25.7, -286.5, 1], [22.5, 39.7, -363, 0.9], [27, 41.1, -363, 0.94], [31.5, 43.2, -364.5, 0.88], [87, 34.4, -144, 1.01], [91.5, 36.5, -145.5, 1.06], [97.5, 37.9, -138, 0.91], [109.5, 46.3, -133.5, 0.9],
        [97.5, 39.5, -142.5, 1.22], [102, 42.6, -141, 1.07], [90, 35.9, -150, 0.97], [142.5, 62.7, -238.5, 1.06], [106.5, 46.1, -139.5, 0.93], [100.5, 43, -148.5, 1.18], [138, 60.9, -238.5, 1.11], [37.5, 44.5, -361.5, 1.15],
        [121.5, 45.9, -114, 1.13], [96, 38.6, -148.5, 0.81], [138, 48.7, -165, 1.11], [138, 49.6, -171, 1.1], [42, 56.1, -390, 0.92], [186, 65.3, -192, 0.81], [-40.5, 9.4, -301.5, 1.18], [-31.5, 19.5, -316.5, 1.22],
        [43.5, 36.3, -319.5, 1.23],
      ],
    },
    {
      kind: 'umbrella', sunk: 0.35, spots: [
        [64.5, 26.9, -175.5, 0.91], [45, 24.1, -255, 0.81], [93, 35.9, -141, 0.92], [-36, 13.7, -306, 0.97], [-19.5, 30.8, -337.5, 0.96], [15, 52.3, -384, 0.95],
      ],
    },
    {
      kind: 'olive', sunk: 0.3, spots: [
        [-345, 8.2, 255, 1.03], [-402, 12.6, 210, 0.76], [-447, 17.2, 117, 0.94], [331.5, 15.4, -30, 0.86], [333, 17.7, -45, 1], [120, 56.6, -288, 1.07], [147, 61.1, -288, 1.01], [102, 34.6, -183, 0.8],
        [138, 61.8, -291, 0.91], [105, 50.3, -285, 1.11], [153, 59.4, -285, 1.14], [123, 40.2, -181.5, 1.07], [-33, 20.7, -321, 1.22], [-6, 23.1, -324, 1.11], [81, 32.8, -151.5, 1.1],
      ],
    },
    {
      kind: 'scrub', sunk: 0.25, spots: [
        [-375, 12, 243, 1.84], [-379.5, 13.3, 250.5, 1.41], [-375, 10.1, 237, 1.84], [-381, 14.2, 243, 1.58], [-381, 12.5, 237, 1.19], [-385.5, 12.9, 232.5, 1.12], [-409.5, 17, 219, 1.33], [-406.5, 15.4, 214.5, 1.19],
        [-412.5, 17.8, 214.5, 1.44], [-418.5, 19.4, 214.5, 1.6], [-412.5, 15.9, 208.5, 1.54], [-424.5, 21, 214.5, 1.35], [-411, 13.3, 201, 1.75], [-417, 17, 204, 1.53], [-420, 15.6, 196.5, 1.33], [-417, 14.8, 192, 1.54],
        [-423, 17.4, 192, 1.48], [-427.5, 17.7, 189, 1.36], [-423, 15.4, 186, 1.82], [-427.5, 16.9, 183, 1.48], [-426, 16.2, 177, 1.43], [-444, 17.8, 148.5, 1.42], [-451.5, 18.9, 136.5, 1.63], [-453, 20.1, 130.5, 1.55],
        [-447, 16.1, 126, 1.42], [-457.5, 21.5, 127.5, 1.84], [-451.5, 18.6, 123, 1.4], [-457.5, 20.3, 121.5, 1.73], [-454.5, 20.3, 117, 1.21], [-459, 22.4, 114, 1.54], [-451.5, 17.5, 112.5, 1.35], [-456, 19.9, 108, 1.55],
        [-462, 23.3, 108, 1.14], [-450, 18.3, 105, 1.71],
      ],
    },
  ],
};

type TerraceSpot = readonly [lateral: number, back: number, level: number, scale: number];

export const TERRACE_GREEN: { readonly sunk: number; readonly growths: readonly { readonly kind: string; readonly spots: readonly TerraceSpot[] }[] } = {
  sunk: 0.15,
  growths: [
    {
      kind: 'umbrella', spots: [
        [200.3, 12, 1, 0.79], [133.7, -5, 0, 0.9], [92.3, -4.2, 0, 0.91], [156.2, -3.4, 0, 0.77],
      ],
    },
    {
      kind: 'cypress', spots: [
        [70.7, -5, 0, 1.14], [118.4, -2.6, 0, 1.15], [146.3, -5, 0, 1.17], [115.7, -5, 0, 1.18], [36.5, -5, 0, 1.18], [33.8, -5, 0, 1.12],
      ],
    },
    {
      kind: 'olive', spots: [
        [62.6, -8.2, 0, 1.2], [78.8, -9.8, 0, 1.2], [101.3, -9.8, 0, 1.17], [123.8, -9.8, 0, 1.23], [151.7, -9, 0, 1.24], [84.2, -9.8, 0, 1.14], [95.9, -9.8, 0, 1.15], [118.4, -9.8, 0, 1.17], [28.4, -8.2, 0, 1.21], [43.7, -8.2, 0, 1.22],
        [38.3, -9, 0, 1.21], [50, 23.2, 1, 1.08],
      ],
    },
  ],
};

export type HarbourSpot = readonly [station: number, lateral: number, rise: number, scale: number, seed: number];

interface HarbourGrowth {
  readonly kind: string;
  readonly variant?: string;
  readonly facing?: boolean;
  readonly pot?: number;
  readonly spots: readonly HarbourSpot[];
}

const CLIMB = [[0, 0.1, 0, 0.5], [0.12, 0.05, 0.6, 0.52], [-0.18, 0, 1.25, 0.58], [0.2, -0.05, 1.95, 0.66], [-0.3, -0.08, 2.7, 0.7]] as const;
const climber = (station: number, lateral: number, seed: number): HarbourSpot[] => CLIMB.map(([along, out, rise, scale], i) => [station + along, lateral + out, rise, scale, seed + i * 0.0004]);

export const HARBOUR_GREEN: { readonly street: number; readonly growths: readonly HarbourGrowth[] } = {
  street: -0.04,
  growths: [
    { kind: 'olive', variant: 'b', pot: 1.45, spots: [[1800.95, 13.85, -0.06, 0.44, 0.6], [1809.9, 13.64, -0.06, 0.42, 0.3], [1816.9, 13.66, -0.06, 0.43, 0.2], [1821.5, 13.64, -0.06, 0.4, 0.55], [1826.75, 13.64, -0.06, 0.45, 0.4], [1838.3, 13.66, -0.06, 0.42, 0.1], [1846.6, 13.64, -0.06, 0.44, 0.35], [1852.4, 13.66, -0.06, 0.41, 0.59], [1859.8, 13.64, -0.06, 0.44, 0.39]] },
    { kind: 'bougain', variant: 'b', facing: true, spots: [climber(1804.3, 14.95, 0.05), climber(1819.1, 14.5, 0.1), climber(1834.8, 14.5, 0.18), climber(1842.65, 14.5, 0.06), climber(1861, 14.5, 0.15)].flat() },
    { kind: 'olive', variant: 'b', spots: [[1809.4, -14.9, -1.3, 1.02, 0.28], [1833.6, -15, -1.35, 0.96, 0.4], [1853.8, -14.9, -1.3, 1.04, 0.2]] },
    { kind: 'bougain', variant: 'b', facing: true, spots: [[1805, -15, -1.15, 1.46, 0.05], [1815.4, -15.1, -1.15, 1.5, 0.1], [1819.2, -15, -1.15, 1.42, 0.15], [1839.6, -15.1, -1.15, 1.5, 0.11], [1843.4, -14.9, -1.15, 1.4, 0.02], [1859.4, -15.1, -1.15, 1.5, 0.18], [1868.4, -15, -1.15, 1.44, 0.06]] },
  ],
};

export function harbourPlants(track: Track, names: readonly string[]): Float32Array {
  const wide = Object.keys(PLANT_ROW).length, { turn } = TOWN_PLANTS, pots = names.indexOf(POT.piece);
  return Float32Array.from(HARBOUR_GREEN.growths.flatMap(({ kind, variant, facing, pot, spots }) => {
    const pieces = names.flatMap((name, piece) => (name.split('-')[0] === kind && (variant === undefined || name.endsWith(`-${variant}`)) ? [piece] : [])), potted = pot !== undefined && pots >= 0 ? pot : 0;
    if (pieces.length === 0) return [];
    return spots.flatMap(([station, lateral, rise, scale, seed], i) => {
      const at = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), away = Math.sign(lateral);
      const stand = (piece: number, up: number, size: number, own: number): number[] => {
        const row = new Array<number>(wide).fill(0);
        row[PLANT_ROW.piece] = piece;
        row[PLANT_ROW.x] = at.x + at.nx * lateral;
        row[PLANT_ROW.y] = HARBOUR_GREEN.street + up;
        row[PLANT_ROW.z] = at.z + at.nz * lateral;
        row[PLANT_ROW.yaw] = facing ? Math.atan2(-at.nx * away, -at.nz * away) : i * turn;
        row[PLANT_ROW.scale] = size;
        row[PLANT_ROW.station] = station;
        row[PLANT_ROW.seed] = own;
        return row;
      };
      const plant = stand(pieces[i % pieces.length] ?? 0, rise + POT.soil * potted, scale, seed);
      return potted > 0 ? [...plant, ...stand(pots, 0, potted, seed)] : plant;
    });
  }));
}

function planted(track: Track, names: readonly string[], growths: readonly TownGrowth[]): Float32Array {
  const { turn, seed } = TOWN_PLANTS, locate = coarseLocator(track), wide = Object.keys(PLANT_ROW).length;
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

export const townPlants = (track: Track, names: readonly string[]): Float32Array => planted(track, names, TOWN_PLANTS.growths);

export function terraceGrowths(track: Track): readonly TownGrowth[] {
  const { place } = harbourPlace(track), { sunk, growths } = TERRACE_GREEN;
  return growths.map(({ kind, spots }) => ({ kind, sunk, spots: spots.map(([lateral, back, level, scale]): Spot => {
    const [x, z] = place(lateral, back);
    return [x, quayTop(level), z, scale];
  }) }));
}

export const terracePlants = (track: Track, names: readonly string[]): Float32Array => planted(track, names, terraceGrowths(track));

export function withTownPlants(track: Track, dress: Dress): Dress {
  const names = [...dress.note.plants, POT.piece], extra = Float32Array.from([...townPlants(track, names), ...terracePlants(track, names), ...harbourPlants(track, names)]), plants = new Float32Array(dress.plants.length + extra.length);
  plants.set(dress.plants);
  plants.set(extra, dress.plants.length);
  return { ...dress, note: { ...dress.note, plants: names }, plants };
}
