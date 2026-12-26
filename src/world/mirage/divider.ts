import { lerp } from '../../../sim/math.ts';
import { GORE, SKY } from '../../../sim/mirage/sky-way.ts';
import { railOffset } from '../../../sim/relief.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';
import type { Outline } from './loft.ts';
import type { Triple } from './solid.ts';
import { waysOf } from './way-deck.ts';

export const DIVIDER = {
  wall: SKY.parts + GORE.softMetres,
  cushion: { long: 3.4, bays: 3, tall: 0.84, front: 0.62 },
  metres: 3.25,
  grows: 5,
  tall: [0.62, 0.98],
  base: { up: 0.09, knee: 0.36, share: 0.62, top: 0.15 },
  barrier: 0.28,
  joins: { metres: 3.9, from: 654, after: GORE.meets, half: 0.32, pieces: 3 },
  sunk: 0.12,
} as const;

export interface DividerSpot {
  readonly station: number;
  readonly lateral: number;
  readonly half: number;
  readonly tall: number;
}

const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

export function onMain(track: Track, station: number, lateral: number, y = 0): Triple {
  const { x, z, nx, nz } = frameAlong(track, station, frame);
  return [x + nx * lateral, y, z + nz * lateral];
}

export function acrossMain(track: Track, station: number): Triple {
  const { nx, nz } = frameAlong(track, station, frame);
  return [nx, 0, nz];
}

export const oldBarrier = (track: Track, station: number): number => (track.relief ? railOffset(track, track.relief, station) : track.wallOffset) + DIVIDER.barrier;

export function dividerSpots(track: Track): DividerSpot[] {
  const { wall, metres, grows, tall: [low, high], joins } = DIVIDER, { gore } = waysOf(track), steps = Math.round((SKY.nose - wall) / metres);
  const spots = Array.from({ length: steps + 1 }, (_, i): DividerSpot => {
    const along = wall + (SKY.nose - wall) * i / steps, { station, at, half } = gore(along);
    return { station, lateral: at, half, tall: low + (high - low) * Math.min(1, (along - wall) / grows) };
  });
  const { station, at, half } = gore(SKY.nose), lateral = oldBarrier(track, joins.after);
  return [...spots, ...Array.from({ length: joins.pieces }, (_, i): DividerSpot => {
    const share = (i + 1) / joins.pieces;
    return { station: lerp(station, joins.after, share), lateral: lerp(at, lateral, share), half: lerp(half, joins.half, share), tall: high };
  })];
}

export function wallOutline({ half, tall }: DividerSpot): Outline {
  const { up, knee, share, top } = DIVIDER.base, { sunk } = DIVIDER;
  return [[half, -sunk], [half, up], [half * share, knee], [top, tall], [-top, tall], [-half * share, knee], [-half, up], [-half, -sunk]];
}
