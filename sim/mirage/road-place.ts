import { mod, wrapAngle } from '../math.ts';
import { railOffset, type Relief } from '../relief.ts';
import { frameAlong, sampleAt, type Track, type TrackFrame } from '../track.ts';
import type { Corridor } from '../world/car-contact.ts';

export const ROAD_PLACE = {
  rounds: 12,
  close: 0.0000001,
  slantReach: 2,
  slantMost: 0.6,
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

export function corridorAt(track: Track, relief: Relief, distance: number, frame: TrackFrame, margin: number, outline: boolean, lateral = 0): Corridor {
  const { x, z, tx, tz, nx, nz } = frame, station = mod(distance, track.length), bend = outline ? sampleAt(track, Math.round(distance / track.spacing)).curvature : 0;
  const left = railOffset(track, relief, station, 1), right = railOffset(track, relief, station, -1);
  if (!relief.sides || left === right) return { x, z, tx, tz, bend, room: left - margin, outline };
  const { slantReach: reach, slantMost: most } = ROAD_PLACE, side = left - lateral < right + lateral ? 1 : -1, near = side > 0 ? left : right, half = (left + right) / 2;
  const slope = (railOffset(track, relief, station + reach, side) - railOffset(track, relief, station - reach, side)) / (reach * 2), slant = Math.abs(slope) < most ? slope * side : 0, long = Math.hypot(1, slant);
  const wx = (tx + nx * slant) / long, wz = (tz + nz * slant) / long;
  return { x: x + nx * side * near - wz * side * half, z: z + nz * side * near + wx * side * half, tx: wx, tz: wz, bend: slant === 0 ? bend : 0, room: half - margin, outline };
}
