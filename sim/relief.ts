import { clamp, lerp, wrapAngle } from './math.ts';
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

export interface Sides {
  readonly left: readonly (readonly Rail[])[];
  readonly right: readonly (readonly Rail[])[];
}

export interface Relief {
  readonly rails: readonly Rail[];
  readonly sides?: Sides;
  readonly gentle?: readonly [number, number];
  readonly snug?: readonly [number, number];
  readonly railBounce: number;
  readonly jumps: readonly Jump[];
  readonly rescues: readonly Rescue[];
  readonly hardLanding: number;
  height(station: number, lateral: number, flat: number): number;
  base(station: number): number;
  bank?(station: number, lateral: number): number;
  paved?(station: number, lateral: number): boolean;
  passing?(station: number): boolean;
}

export interface Guided {
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly yaw: number;
  readonly closing: number;
}

export interface Box {
  readonly yaw: number;
  readonly halfLength: number;
}

export const GRADE = { ledge: 0.9 } as const;

export const SNUG = { step: 1, steepest: 0.3, near: 0.4 } as const;

export function gradeOf(behind: number, here: number, ahead: number, reach: number): number {
  const rise = ahead - here, run = here - behind, up = Math.abs(rise) < GRADE.ledge, down = Math.abs(run) < GRADE.ledge;
  return (up && down ? rise + run : up ? rise * 2 : down ? run * 2 : 0) / (reach * 2);
}

function offsetAlong(rails: readonly Rail[], station: number): number | null {
  const first = rails[0], last = rails[rails.length - 1];
  if (!first || !last || station < first.station || station > last.station) return null;
  let low = 0, high = rails.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((rails[middle]?.station ?? Infinity) <= station) low = middle;
    else high = middle;
  }
  const a = rails[low], b = rails[high];
  return a && b ? lerp(a.offset, b.offset, clamp((station - a.station) / Math.max(b.station - a.station, 1e-6), 0, 1)) : null;
}

export function railOffset(track: Track, relief: Relief, station: number, side = 0): number {
  const runs = side === 0 || !relief.sides ? [] : side > 0 ? relief.sides.left : relief.sides.right;
  for (const run of runs) {
    const own = offsetAlong(run, station);
    if (own !== null) return own;
  }
  return offsetAlong(relief.rails, station) ?? track.wallOffset;
}

export const onTarmac = (track: Track, station: number, lateral: number): boolean => Math.abs(lateral) <= track.halfWidth + track.kerbWidth || (track.relief?.paved?.(station, lateral) ?? false);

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

const within = (stretch: readonly [number, number] | undefined, station: number): boolean => stretch !== undefined && station >= stretch[0] && station < stretch[1];

export function guideAlongRails(track: Track, relief: Relief, index: number, x: number, z: number, vx: number, vz: number, halfWidth: number, box?: Box): Guided | null {
  const sample = sampleAt(track, index), snug = box && within(relief.snug, sample.s) ? box : null, ahead = Math.atan2(sample.tx, sample.tz);
  const lateral = (x - sample.x) * sample.nx + (z - sample.z) * sample.nz;
  const faces = (side: number): number => ahead + (snug ? side * Math.atan(clamp((railOffset(track, relief, sample.s + SNUG.step, side) - railOffset(track, relief, sample.s - SNUG.step, side)) / (2 * SNUG.step), -SNUG.steepest, SNUG.steepest)) : 0);
  const reach = (side: number): number => (snug ? halfWidth * Math.abs(Math.cos(snug.yaw - faces(side))) + snug.halfLength * Math.abs(Math.sin(snug.yaw - faces(side))) : halfWidth);
  const left = lateral - railOffset(track, relief, sample.s, 1) + reach(1), right = -lateral - railOffset(track, relief, sample.s, -1) + reach(-1);
  const side = left > right ? 1 : -1, over = Math.max(left, right);
  if (over <= (snug ? -SNUG.near : 0)) return null;
  const wall = faces(side), nx = snug ? Math.cos(wall) : sample.nx, nz = snug ? -Math.sin(wall) : sample.nz, outward = over > 0 ? (vx * nx + vz * nz) * side : 0;
  const removed = Math.max(0, outward) * (1 + relief.railBounce) * side;
  return {
    x: x - sample.nx * side * Math.max(0, over), z: z - sample.nz * side * Math.max(0, over),
    vx: vx - nx * removed, vz: vz - nz * removed,
    yaw: snug && side * wrapAngle(snug.yaw - wall) <= 0 ? snug.yaw : wall, closing: Math.max(0, outward),
  };
}

export const guidedGently = (relief: Relief, station: number): boolean => within(relief.gentle, station);

export const overGap = (relief: Relief, station: number): boolean => relief.rescues.some(({ from, to }) => station >= from && station < to);

export function rescueAt(relief: Relief, station: number, bodyY: number, surface: number): Rescue | null {
  const rescue = relief.rescues.find((entry) => station >= entry.from && station < entry.to);
  if (!rescue) return null;
  return bodyY < rescue.below || (surface > 0 && bodyY < surface + rescue.below) ? rescue : null;
}
