import { COURSE_METRES, roadLift } from '../../../sim/mirage/course.ts';
import { mod } from '../../../sim/math.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';

export type Side = 1 | -1;

export interface BannerPole {
  readonly station: number;
  readonly side: Side;
  readonly picture: number;
}

export interface OverheadCloth {
  readonly station: number;
  readonly high: number;
  readonly wide: number;
  readonly sag: number;
  readonly picture: 'start' | 'town';
}

export interface Bunting {
  readonly station: number;
  readonly high: number;
  readonly sag: number;
}

export const LAUNCH_DAY = {
  poles: { hill: 12.94, bay: -13.2, mast: 13.1 },
  avenue: { hill: [[20, 0], [36, 1], [52, 2], [68, 3], [84, 0], [100, 1]], bay: [[28, 2], [60, 3], [76, 1]] },
  town: { hill: [[1829, 1], [1843, 0], [1857, 2], [1867, 3]], bay: [[1821, 0], [1829, 3], [1843, 2], [1857, 1], [1870, 0]] },
  overhead: [
    { station: 168, high: 8.7, wide: 20, sag: 0.5, picture: 'start' },
    { station: 1836, high: 8.9, wide: 10, sag: 0.8, picture: 'town' },
  ],
  bunting: [{ station: 1850, high: 8.5, sag: 1.2 }, { station: 1864, high: 8.6, sag: 1.3 }],
  board: { station: 320, lateral: 24, faces: 225, low: 10, size: [14, 5], sunk: 5.8, flags: [-6.4, 0, 6.4] },
  posters: { from: 236.4, each: 1.56, pictures: [0, 1, 3, 0, 2, 1, 0, 3], wall: { foot: 12.98, y: -0.4, lean: 0.011 }, off: 0.012, y: [1.42, 1.78], tilt: 0.05, size: [1.4, 1.954] },
  lookout: { from: 2327, to: 2371, lateral: [-13.3, -16.9], flags: [[2328.6, 0], [2369.6, 2]] },
} as const satisfies {
  readonly overhead: readonly OverheadCloth[];
  readonly bunting: readonly Bunting[];
} & Record<string, unknown>;

export function planPoles(): BannerPole[] {
  const { avenue, town } = LAUNCH_DAY, row = (spots: readonly (readonly [number, number])[], side: Side): BannerPole[] => spots.map(([station, picture]) => ({ station, side, picture }));
  return [...row(avenue.hill, 1), ...row(avenue.bay, -1), ...row(town.hill, 1), ...row(town.bay, -1)];
}

export function onLookout(track: Track, station: number, x: number, z: number): boolean {
  const { from, to, lateral: [near, far] } = LAUNCH_DAY.lookout, at = mod(station, track.length);
  if (at < from - 2 || at > to + 2) return false;
  const frame = frameAlong(track, at, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), across = (x - frame.x) * frame.nx + (z - frame.z) * frame.nz;
  return across < near && across > far;
}

export function beforeBoard(track: Track): (x: number, z: number) => readonly [across: number, ahead: number] {
  const { station, lateral, faces } = LAUNCH_DAY.board, foot = { ...frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }) }, aim = frameAlong(track, faces, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  const x0 = foot.x + foot.nx * lateral, z0 = foot.z + foot.nz * lateral, long = Math.hypot(aim.x - x0, aim.z - z0), fx = (aim.x - x0) / long, fz = (aim.z - z0) / long;
  return (x, z) => [(x - x0) * fz - (z - z0) * fx, (x - x0) * fx + (z - z0) * fz];
}

export interface Hang {
  readonly end: number;
  readonly sag: number;
}

export function ropeDrop(across: number, half: number, sag: number): number {
  const share = (across + half) / (half * 2);
  return sag * 4 * share * (1 - share);
}

export function hangOn(wide: number, half: number, sag: number): Hang {
  const end = ropeDrop(-wide / 2, half, sag);
  return { end, sag: sag - end };
}

export const roadAt = (station: number): number => roadLift(mod(station, COURSE_METRES));
