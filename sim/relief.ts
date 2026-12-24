import { clamp, lerp } from './math.ts';
import { sampleAt, type Track } from './track.ts';

export interface Rail {
  readonly station: number;
  readonly offset: number;
}

export interface Jump {
  readonly from: number;
  readonly to: number;
  readonly landing: number;
  readonly height: number;
  readonly climb: number;
  readonly gravityScale: readonly [number, number];
  readonly step: number;
  readonly bounce: number;
}

export interface Flight {
  readonly climb: number;
  readonly gravityScale: number;
}

export interface Rescue {
  readonly from: number;
  readonly to: number;
  readonly station: number;
  readonly speed: number;
  readonly below: number;
  readonly seconds: number;
  readonly sinking: number;
}

export interface Relief {
  readonly rails: readonly Rail[];
  readonly railBounce: number;
  readonly jumps: readonly Jump[];
  readonly rescues: readonly Rescue[];
  readonly hardLanding: number;
  height(station: number, lateral: number, flat: number): number;
  base(station: number): number;
}

export interface Guided {
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly yaw: number;
  readonly closing: number;
}

export const GRADE = { ledge: 0.9 } as const;

export function gradeOf(behind: number, here: number, ahead: number, reach: number): number {
  const rise = ahead - here, run = here - behind, up = Math.abs(rise) < GRADE.ledge, down = Math.abs(run) < GRADE.ledge;
  return (up && down ? rise + run : up ? rise * 2 : down ? run * 2 : 0) / (reach * 2);
}

export function railOffset(track: Track, relief: Relief, station: number): number {
  const { rails } = relief;
  for (let i = 0; i < rails.length - 1; i++) {
    const a = rails[i], b = rails[i + 1];
    if (!a || !b || station < a.station || station > b.station) continue;
    return lerp(a.offset, b.offset, clamp((station - a.station) / (b.station - a.station), 0, 1));
  }
  return track.wallOffset;
}

export function launch(relief: Relief, station: number, speed: number, bodyY: number, climb: number, gravity: number): Flight | null {
  const jump = relief.jumps.find((entry) => station >= entry.from && station < entry.to);
  if (!jump) return null;
  const seconds = (jump.landing - station) / Math.max(speed, 1), up = Math.min(climb, jump.climb);
  const wanted = 2 * (bodyY - jump.height + up * seconds) / (seconds * seconds);
  return { climb: up, gravityScale: clamp(wanted / gravity, ...jump.gravityScale) };
}

export function deckStruck(relief: Relief, before: number, nose: number, bodyY: number): Jump | null {
  return relief.jumps.find(({ to, height, step }) => before < to && nose >= to && bodyY < height - step) ?? null;
}

export function guideAlongRails(track: Track, relief: Relief, index: number, x: number, z: number, vx: number, vz: number, halfWidth: number): Guided | null {
  const sample = sampleAt(track, index);
  const offset = railOffset(track, relief, sample.s);
  const lateral = (x - sample.x) * sample.nx + (z - sample.z) * sample.nz;
  const side = Math.sign(lateral), over = Math.abs(lateral) - (offset - halfWidth);
  if (over <= 0) return null;
  const outward = (vx * sample.nx + vz * sample.nz) * side;
  const removed = Math.max(0, outward) * (1 + relief.railBounce) * side;
  return {
    x: x - sample.nx * side * over, z: z - sample.nz * side * over,
    vx: vx - sample.nx * removed, vz: vz - sample.nz * removed,
    yaw: Math.atan2(sample.tx, sample.tz), closing: Math.max(0, outward),
  };
}

export const overGap = (relief: Relief, station: number): boolean => relief.rescues.some(({ from, to }) => station >= from && station < to);

export function rescueAt(relief: Relief, station: number, bodyY: number, surface: number): Rescue | null {
  const rescue = relief.rescues.find((entry) => station >= entry.from && station < entry.to);
  if (!rescue) return null;
  return bodyY < rescue.below || (surface > 0 && bodyY < surface + rescue.below) ? rescue : null;
}
