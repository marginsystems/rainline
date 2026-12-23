import { mod, wrapAngle } from '../math.ts';
import { railOffset, type Relief } from '../relief.ts';
import { frameAlong, sampleAt, type Track, type TrackFrame } from '../track.ts';
import type { Corridor } from '../world/car-contact.ts';

export const ROAD_PLACE = {
  rounds: 12,
  close: 0.0000001,
} as const;

export interface RoadSpot {
  readonly distance: number;
  readonly lateral: number;
}

export const blankFrame = (): TrackFrame => ({ x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });

const here = blankFrame();

export function spotOf(track: Track, x: number, z: number, near: number): RoadSpot {
  let distance = near;
  for (let round = 0; round < ROAD_PLACE.rounds; round++) {
    frameAlong(track, distance, here);
    const along = (x - here.x) * here.tx + (z - here.z) * here.tz;
    distance += along;
    if (Math.abs(along) < ROAD_PLACE.close) break;
  }
  frameAlong(track, distance, here);
  return { distance, lateral: (x - here.x) * here.nx + (z - here.z) * here.nz };
}

export const headingAt = (frame: TrackFrame): number => Math.atan2(frame.tx, frame.tz);

export const nearTurn = (angle: number, near: number): number => near + wrapAngle(angle - near);

export function corridorAt(track: Track, relief: Relief, distance: number, frame: TrackFrame, margin: number, outline: boolean): Corridor {
  const { x, z, tx, tz } = frame;
  return { x, z, tx, tz, bend: outline ? sampleAt(track, Math.round(distance / track.spacing)).curvature : 0, room: railOffset(track, relief, mod(distance, track.length)) - margin, outline };
}
