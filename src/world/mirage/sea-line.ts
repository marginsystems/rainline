import { mod } from '../../../sim/math.ts';
import { createWays, SKY } from '../../../sim/mirage/sky-way.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';

export interface SeaRoom {
  readonly from: number;
  readonly to: number;
  readonly metres: number;
}

export const SEA_ROOM: readonly SeaRoom[] = [
  { from: SKY.nose, to: SKY.leaps + 60, metres: 24 },
  { from: SKY.dives + 10, to: SKY.closes, metres: 34 },
];

const known = new WeakMap<Track, Track>();

export function seaLine(main: Track): Track {
  const found = known.get(main);
  if (found) return found;
  const { track } = createWays(main).sky;
  known.set(main, track);
  return track;
}

export function lineAway({ samples, spacing }: Track, x: number, z: number, from: number, to: number): number {
  let least = Number.POSITIVE_INFINITY;
  for (let i = Math.floor(from / spacing); i <= Math.ceil(to / spacing); i++) {
    const sample = samples[mod(i, samples.length)];
    if (sample) least = Math.min(least, Math.hypot(sample.x - x, sample.z - z));
  }
  return least;
}

export const clearOfLine = (line: Track, x: number, z: number, rooms: readonly SeaRoom[] = SEA_ROOM): boolean => rooms.every(({ from, to, metres }) => lineAway(line, x, z, from, to) >= metres);

export interface SeaSpot {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

const blank = (): TrackFrame => ({ x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });

export function besideLine(line: Track, along: number, lateral: number): SeaSpot {
  const { x, z, tx, tz, nx, nz } = frameAlong(line, along, blank());
  return { x: x + nx * lateral, z: z + nz * lateral, yaw: Math.atan2(tx, tz) };
}
