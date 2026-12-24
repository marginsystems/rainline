import { mod } from '../../../sim/math.ts';
import { COURSE_METRES, courseHeight, roadLift, STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { between, seededRandom } from '../random.ts';
import { terraced, VERGE, vergeHeight } from './ground-plan.ts';
import { screeLift } from './scree-plan.ts';

export type SignKind = 'fast' | 'slow' | 'bend' | 'rocks' | 'town' | 'tunnel' | 'narrow' | 'view';

export const SIGN_KINDS: readonly SignKind[] = ['fast', 'slow', 'bend', 'rocks', 'town', 'tunnel', 'narrow', 'view'];

export interface RoadsideSpot {
  readonly station: number;
  readonly lateral: number;
  readonly y: number;
  readonly turn: number;
  readonly lean: number;
  readonly size: number;
  readonly seed: number;
}

export interface SignSpot {
  readonly station: number;
  readonly side: 1 | -1;
  readonly kind: SignKind;
}

const LAP = COURSE_METRES;

export const ROADSIDE = {
  span: [1878, LAP + STATION.tunnelFrom - 5],
  paved: 12.5,
  posts: { every: 24, lateral: 12.76, lean: 0.05 },
  stones: { every: 100, lateral: 12.98 },
  reflectors: { every: 5.8, lateral: -12.29, y: 0.56 },
  loose: {
    land: { each: 0.3, lateral: [10.95, 14.5], size: [0.035, 0.15], bias: 0.7 },
    fallen: { each: 2.6, lateral: [12.7, 14.7], size: [0.16, 0.58], bias: 1 },
    sea: { each: 0.62, lateral: [-12.2, -10.7], size: [0.03, 0.11], bias: 1.6 },
  },
  signs: [
    { station: 1902, side: -1, kind: 'fast' }, { station: 1984, side: -1, kind: 'bend' }, { station: 2086, side: 1, kind: 'rocks' }, { station: 2142, side: -1, kind: 'view' },
    { station: 2206, side: -1, kind: 'slow' }, { station: 2322, side: -1, kind: 'bend' }, { station: 2404, side: 1, kind: 'rocks' }, { station: 2484, side: -1, kind: 'town' },
    { station: 2556, side: -1, kind: 'slow' }, { station: LAP + 44, side: -1, kind: 'narrow' }, { station: LAP + 98, side: -1, kind: 'fast' }, { station: LAP + 214, side: -1, kind: 'tunnel' }, { station: LAP + 300, side: -1, kind: 'slow' },
  ] as readonly SignSpot[],
  sign: { lateral: [-13.12, 12.98], size: 0.98, y: 2.05, turn: 0.1, pole: [0.032, 3.4], behind: 0.045 },
} as const;

export const crestLift = (station: number): number => courseHeight(mod(station, LAP), 0, 0) - roadLift(mod(station, LAP));

export function footing(station: number, lateral: number): number {
  const ground = lateral > 0 ? vergeHeight(Math.max(VERGE.from, lateral)) + screeLift(station, lateral) : 0.03;
  return Math.abs(lateral) < ROADSIDE.paved ? Math.max(ground, crestLift(station)) : ground;
}

const lapped = (station: number): number => mod(station, LAP);
const signed = (station: number): boolean => lapped(station) > STATION.chevronsFrom - 6 && lapped(station) < STATION.chevronsTo + 6;

export function planPosts(): RoadsideSpot[] {
  const random = seededRandom(61), spots: RoadsideSpot[] = [], { posts, span } = ROADSIDE;
  for (let station: number = span[0]; station < span[1]; station += posts.every) {
    if (terraced(lapped(station)) || signed(station)) continue;
    spots.push({ station, lateral: posts.lateral, y: footing(station, posts.lateral), turn: (random() - 0.5) * 0.2, lean: (random() - 0.5) * posts.lean * 2, size: 1, seed: random() });
  }
  return spots;
}

export function planStones(): RoadsideSpot[] {
  const random = seededRandom(62), spots: RoadsideSpot[] = [], { stones, span } = ROADSIDE;
  for (let station: number = span[0] + stones.every / 2; station < span[1]; station += stones.every) {
    if (terraced(lapped(station)) || signed(station)) continue;
    spots.push({ station, lateral: stones.lateral, y: footing(station, stones.lateral) - 0.06, turn: (random() - 0.5) * 0.12, lean: (random() - 0.5) * 0.08, size: 1, seed: random() });
  }
  return spots;
}

export function planLoose(): RoadsideSpot[] {
  const random = seededRandom(63), spots: RoadsideSpot[] = [], { loose, span } = ROADSIDE;
  for (const { each, lateral: [low, high], size, bias } of Object.values(loose)) for (let station: number = span[0]; station < span[1]; station += each * between(random, 0.4, 1.6)) {
    const lateral = low + (high - low) * random() ** bias, small = random() ** 2.4, across = between(() => small, size[0], size[1]);
    if (terraced(lapped(station)) && lateral > ROADSIDE.paved) continue;
    spots.push({ station, lateral, y: footing(station, lateral) + across * 0.12, turn: random() * Math.PI * 2, lean: random() * Math.PI * 2, size: across, seed: random() });
  }
  return spots;
}

export const clearOfCars = (lateral: number, size: number): boolean => Math.abs(lateral) > WIDTH.wall || size < ROADSIDE.loose.land.size[1] + 0.001;
