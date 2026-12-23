import { clamp, smoothstep } from '../math.ts';
import { between, firstTouch, overlapOf, touchingMiddle, type CarHull, type Overlap, type Pose } from './car-hull.ts';

export const CAR_CONTACT = {
  restitution: 0.12,
  bounceFrom: [0.6, 3],
  friction: 0.35,
  passes: 8,
  meets: 3,
  parting: 40,
  gap: 0.0001,
  slack: 0.0004,
  braceWithin: 0.004,
  braceFrom: 0.25,
  heavier: 6,
  leastSlide: 0.000001,
  still: 0.000001,
} as const;

export interface Corridor {
  readonly x: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
  readonly bend: number;
  readonly room: number;
  readonly outline: boolean;
}

export interface RoadBody {
  hull: CarHull;
  readonly mass: number;
  readonly inertia: number;
  readonly heft?: number;
  readonly keep?: number;
  readonly low: number;
  readonly corridor?: Corridor | null;
  readonly from: { x: number; z: number; yaw: number };
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  turn: number;
  clock?: number;
}

export interface Knock {
  readonly a: RoadBody;
  readonly b: RoadBody;
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly nx: number;
  readonly nz: number;
  readonly closing: number;
  readonly sliding: number;
  readonly force: number;
  readonly pushX: number;
  readonly pushZ: number;
}

export interface WallReach {
  readonly side: number;
  readonly over: number;
  readonly x: number;
  readonly z: number;
}

export type Pairing = (a: RoadBody, b: RoadBody) => boolean;

export function pastWall(body: RoadBody): WallReach | null {
  const { corridor, hull } = body;
  if (!corridor) return null;
  const { tx, tz, bend, room, outline } = corridor, dx = body.x - corridor.x, dz = body.z - corridor.z, lateral = dx * tz - dz * tx, side = lateral < 0 ? -1 : 1;
  if (!outline) return { side, over: Math.abs(lateral) - room, x: 0, z: 0 };
  if (Math.abs(lateral) + hull.radius < room - CAR_CONTACT.braceFrom) return { side, over: Math.abs(lateral) + hull.radius - room, x: 0, z: 0 };
  const along = dx * tx + dz * tz, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw);
  let over = Number.NEGATIVE_INFINITY, x = 0, z = 0;
  for (const { count, xs, zs } of hull.pieces) {
    for (let i = 0; i < count; i++) {
      const px = xs[i] ?? 0, pz = zs[i] ?? 0, rx = px * cos + pz * sin, rz = -px * sin + pz * cos, on = along + rx * tx + rz * tz, past = (lateral + rx * tz - rz * tx - bend * on * on / 2) * side - room;
      if (past <= over) continue;
      over = past;
      x = rx;
      z = rz;
    }
  }
  return { side, over, x, z };
}

export function keepInside(body: RoadBody): boolean {
  const wall = pastWall(body), { corridor } = body;
  if (!wall || !corridor || wall.over <= 0) return false;
  const inX = -corridor.tz * wall.side, inZ = corridor.tx * wall.side, outward = -(body.vx * inX + body.vz * inZ);
  body.x += inX * wall.over;
  body.z += inZ * wall.over;
  if (outward > 0) {
    body.vx += inX * outward;
    body.vz += inZ * outward;
  }
  return true;
}

function braced(body: RoadBody, pushX: number, pushZ: number): boolean {
  const { corridor } = body, wall = corridor ? pastWall(body) : null;
  return wall !== null && corridor !== null && corridor !== undefined && wall.over > -CAR_CONTACT.braceWithin && (pushX * corridor.tz - pushZ * corridor.tx) * wall.side > CAR_CONTACT.braceFrom;
}

const poseAt = (body: RoadBody, time: number): Pose => {
  const clock = body.clock ?? 0;
  return between(body.from, body, clock >= 1 ? 1 : clamp((time - clock) / (1 - clock), 0, 1));
};

export function exchange(a: RoadBody, b: RoadBody, { nx, nz }: Pick<Overlap, 'nx' | 'nz'>, x: number, z: number): Knock {
  const rules = CAR_CONTACT, ax = x - a.x, az = z - a.z, bx = x - b.x, bz = z - b.z;
  const slipX = a.vx + a.turn * az - b.vx - b.turn * bz, slipZ = a.vz - a.turn * ax - b.vz + b.turn * bx, closing = -(slipX * nx + slipZ * nz);
  const tx = -nz, tz = nx, sliding = slipX * tx + slipZ * tz, idle: Knock = { a, b, ax, az, bx, bz, nx, nz, closing, sliding, force: 0, pushX: 0, pushZ: 0 };
  if (closing <= rules.still) return idle;
  const aFixed = braced(a, nx, nz), bFixed = braced(b, -nx, -nz), bounce = 1 + rules.restitution * smoothstep(...rules.bounceFrom, closing);
  const armA = az * nx - ax * nz, armB = bz * nx - bx * nz, gripA = az * tx - ax * tz, gripB = bz * tx - bx * tz;
  const speedA = Math.hypot(a.vx, a.vz), speedB = Math.hypot(b.vx, b.vz);
  let massA = b.keep === undefined ? a.mass : a.heft ?? a.mass, massB = a.keep === undefined ? b.mass : b.heft ?? b.mass, push = 0, drag = 0;
  const lost = (vx: number, vz: number, speed: number, mass: number, sign: number): number => speed > 0 ? -sign * ((push * nx + drag * tx) * vx + (push * nz + drag * tz) * vz) / (speed * mass) : 0;
  for (let round = 0; round < rules.heavier; round++) {
    const inverseA = aFixed ? 0 : 1 / massA, inverseB = bFixed ? 0 : 1 / massB, turnA = a.mass / (a.inertia * massA), turnB = b.mass / (b.inertia * massB);
    push = bounce * closing / (inverseA + inverseB + armA * armA * turnA + armB * armB * turnB);
    const cross = (armA * gripA * turnA + armB * gripB * turnB) * push, slid = sliding + cross, most = rules.friction * push;
    drag = Math.abs(slid) < rules.leastSlide ? 0 : clamp(-slid / (inverseA + inverseB + gripA * gripA * turnA + gripB * gripB * turnB), -most, most);
    const spareA = b.keep === undefined ? 0 : lost(a.vx, a.vz, speedA, massA, 1) / Math.max((1 - b.keep) * speedA, rules.leastSlide), spareB = a.keep === undefined ? 0 : lost(b.vx, b.vz, speedB, massB, -1) / Math.max((1 - a.keep) * speedB, rules.leastSlide);
    if (spareA <= 1 && spareB <= 1) break;
    if (spareA > 1) massA *= spareA;
    if (spareB > 1) massB *= spareB;
  }
  const pushX = push * nx + drag * tx, pushZ = push * nz + drag * tz, turnA = a.mass / (a.inertia * massA), turnB = b.mass / (b.inertia * massB);
  if (!aFixed) {
    a.vx += pushX / massA;
    a.vz += pushZ / massA;
  }
  if (!bFixed) {
    b.vx -= pushX / massB;
    b.vz -= pushZ / massB;
  }
  a.turn += (az * pushX - ax * pushZ) * turnA;
  b.turn -= (bz * pushX - bx * pushZ) * turnB;
  return { ...idle, force: push * (1 / massA + 1 / massB) / bounce, pushX, pushZ };
}

function shove(a: RoadBody, b: RoadBody, { nx, nz, depth }: Overlap): void {
  const whole = depth + CAR_CONTACT.gap, fixedA = braced(a, nx, nz), fixedB = braced(b, -nx, -nz), shareA = fixedA === fixedB ? b.mass / (a.mass + b.mass) : fixedA ? 0 : 1;
  a.x += nx * whole * shareA;
  a.z += nz * whole * shareA;
  b.x -= nx * whole * (1 - shareA);
  b.z -= nz * whole * (1 - shareA);
}

function settle(body: RoadBody, pose: Pose, time: number): void {
  body.from.x = body.x = pose.x;
  body.from.z = body.z = pose.z;
  body.from.yaw = body.yaw = pose.yaw;
  body.clock = time;
}

function carryOn(body: RoadBody, dt: number): void {
  const left = (1 - (body.clock ?? 0)) * dt;
  body.x += body.vx * left;
  body.z += body.vz * left;
  body.yaw += body.turn * left;
  keepInside(body);
}

export function partAll(pairs: readonly (readonly [RoadBody, RoadBody])[]): number {
  let deepest = 0;
  for (let round = 0; round < CAR_CONTACT.parting; round++) {
    deepest = 0;
    for (const [a, b] of pairs) {
      const found = overlapOf(a.hull, a, b.hull, b);
      if (!found || found.depth <= CAR_CONTACT.slack) continue;
      deepest = Math.max(deepest, found.depth);
      shove(a, b, found);
      keepInside(a);
      keepInside(b);
    }
    if (deepest === 0) break;
  }
  return deepest;
}

interface Meeting extends Overlap {
  readonly time: number;
}

function meeting(a: RoadBody, b: RoadBody): Meeting | null {
  const start = Math.max(a.clock ?? 0, b.clock ?? 0), found = firstTouch(a.hull, poseAt(a, start), a, b.hull, poseAt(b, start), b);
  return found && { nx: found.nx, nz: found.nz, depth: found.depth, time: start + found.share * (1 - start) };
}

interface Pair {
  readonly a: RoadBody;
  readonly b: RoadBody;
  next: Meeting | null;
  meets: number;
}

export function meetAll(bodies: readonly RoadBody[], pairing: Pairing, dt: number): Knock[] {
  const pairs = bodies.flatMap((a, i) => bodies.slice(i + 1).filter((b) => pairing(a, b)).map((b): Pair => ({ a, b, next: null, meets: 0 }))), knocks: Knock[] = [];
  if (pairs.length === 0) return knocks;
  for (const body of bodies) body.clock = 0;
  for (const pair of pairs) pair.next = meeting(pair.a, pair.b);
  for (let pass = 0; pass < CAR_CONTACT.passes; pass++) {
    let first: Pair | null = null;
    for (const pair of pairs) if (pair.next && (!first?.next || pair.next.time < first.next.time)) first = pair;
    const next = first?.next;
    if (!first || !next) break;
    const { a, b } = first;
    settle(a, poseAt(a, next.time), next.time);
    settle(b, poseAt(b, next.time), next.time);
    const deep = next.depth > CAR_CONTACT.slack;
    if (deep) {
      shove(a, b, next);
      Object.assign(a.from, { x: a.x, z: a.z });
      Object.assign(b.from, { x: b.x, z: b.z });
    }
    const { x, z } = touchingMiddle(a.hull, a, b.hull, b, deep ? { ...next, depth: 0 } : next), knock = exchange(a, b, next, x, z);
    if (knock.force > 0) knocks.push(knock);
    carryOn(a, dt);
    carryOn(b, dt);
    first.meets += 1;
    for (const pair of pairs) {
      if (pair.a !== a && pair.a !== b && pair.b !== a && pair.b !== b) continue;
      pair.next = pair.meets < CAR_CONTACT.meets ? meeting(pair.a, pair.b) : null;
    }
  }
  partAll(pairs.map(({ a, b }) => [a, b]));
  return knocks;
}
