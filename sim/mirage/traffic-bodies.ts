import { applyImpulse, rotate, setBodyYaw, turnBody, vec, type Quat } from '../body.ts';
import { mod, wrapAngle } from '../math.ts';
import type { Relief } from '../relief.ts';
import { frameAlong, type Track } from '../track.ts';
import { hold, setFlying, TRAFFIC, type Vehicle, type VehicleKind } from '../traffic.ts';
import type { Knock, RoadBody } from '../world/car-contact.ts';
import { carHull, hullOfPieces, pieceOf, type CarHull } from '../world/car-hull.ts';
import { blankFrame, corridorAt, headingAt, nearTurn, spotOf } from './road-place.ts';

export const TRAFFIC_BODIES = {
  models: {
    car: ['corte', 'corte-estate', 'lido', 'pickup', 'taxi', 'police', 'lido-cross'],
    van: ['van', 'ambulance'],
    truck: ['truck'],
    bus: ['bus'],
  },
  kilograms: 1000,
  steady: 5,
  upright: 0.97,
  band: [0.15, 1.1],
  wreckFrom: { side: 9, square: 5.5 },
  sideways: 0.45,
  hitHeight: 0.5,
  lift: 0.085,
  liftMost: 2.5,
} as const;

export const trafficHull = ({ kind, palette }: { readonly kind: VehicleKind; readonly palette: number }): CarHull => {
  const names = TRAFFIC_BODIES.models[kind];
  return carHull(names[palette % names.length] ?? names[0]);
};

type Corner = readonly [x: number, z: number];

const turnOf = (a: Corner, b: Corner, c: Corner): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

export function outerCorners(points: readonly Corner[]): Corner[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: readonly Corner[]): Corner[] => from.reduce<Corner[]>((kept, point) => {
    for (let a = kept[kept.length - 2], b = kept[kept.length - 1]; a && b && turnOf(a, b, point) <= 0; a = kept[kept.length - 2], b = kept[kept.length - 1]) kept.pop();
    return [...kept, point];
  }, []);
  return [...half(sorted).slice(0, -1), ...half([...sorted].reverse()).slice(0, -1)];
}

const rings = new WeakMap<CarHull, readonly Corner[]>();

function ringOf(hull: CarHull): readonly Corner[] {
  const ready = rings.get(hull);
  if (ready) return ready;
  const ring = outerCorners(hull.pieces.flatMap(({ xs, zs }) => Array.from(xs, (x, i): Corner => [x, zs[i] ?? 0])));
  rings.set(hull, ring);
  return ring;
}

export function sliceOf(hull: CarHull, rotation: Quat, halfHeight: number, middle: number, flip: number): CarHull | null {
  const [low, high] = TRAFFIC_BODIES.band, ring = ringOf(hull), raise = (y: number) => ring.map(([x, z]) => rotate(rotation, vec(x * flip, y, z * flip))), bottom = raise(-halfHeight), top = raise(halfHeight), found: Corner[] = [];
  const edge = (a: { x: number; y: number; z: number } | undefined, b: { x: number; y: number; z: number } | undefined): void => {
    if (!a || !b) return;
    const from = middle + a.y, to = middle + b.y;
    if (from >= low && from <= high) found.push([a.x, a.z]);
    for (const level of [low, high]) {
      if (from < level === to < level) continue;
      const share = (level - from) / (to - from);
      found.push([a.x + (b.x - a.x) * share, a.z + (b.z - a.z) * share]);
    }
  };
  ring.forEach((_, i) => {
    const next = (i + 1) % ring.length;
    edge(bottom[i], bottom[next]);
    edge(top[i], top[next]);
    edge(bottom[i], top[i]);
    edge(top[i], bottom[i]);
  });
  const corners = outerCorners(found);
  return corners.length < 3 ? null : hullOfPieces([pieceOf(corners)], high);
}

export interface TrafficBody extends RoadBody {
  readonly vehicle: Vehicle;
}

export function createTrafficBodies(track: Track, relief: Relief) {
  const frame = blankFrame(), base = ({ direction }: Vehicle): number => (direction < 0 ? Math.PI : 0);
  const place = (distance: number, lateral: number): { x: number; z: number; heading: number } => {
    frameAlong(track, distance, frame);
    return { x: frame.x + frame.nx * lateral, z: frame.z + frame.nz * lateral, heading: headingAt(frame) };
  };

  return {
    bodyOf(vehicle: Vehicle, dt: number): TrafficBody | null {
      const { body, flying } = vehicle, { before, half } = body, rules = TRAFFIC_BODIES, up = rotate(body.rotation, vec(0, 1, 0)).y, tilted = flying && up < rules.upright;
      const hull = tilted ? sliceOf(trafficHull(vehicle), body.rotation, half.y, body.position.y, vehicle.direction) : trafficHull(vehicle);
      if (!hull) return null;
      const facing = (rotation: Quat): number => {
        const nose = rotate(rotation, vec(0, 0, 1));
        return Math.atan2(nose.x, nose.z) + base(vehicle);
      };
      const was = place(before.position.z, before.position.x), wasYaw = was.heading + (tilted ? 0 : facing(before.rotation)), at = place(body.position.z, body.position.x), yaw = nearTurn(at.heading + (tilted ? 0 : facing(body.rotation)), wasYaw);
      const mass = body.mass * rules.kilograms, size = half.x * half.x + half.z * half.z, still = flying && body.resting;
      return {
        vehicle, hull, mass, inertia: mass * size / 3 * (flying ? 1 : rules.steady), keep: TRAFFIC.ramSpeedFloor[vehicle.kind],
        low: Math.max(0, relief.height(mod(body.position.z, track.length), body.position.x, 0)) + (tilted ? 0 : flying ? Math.max(0, body.position.y - half.y) : 0),
        corridor: corridorAt(track, relief, body.position.z, frame, 0, true),
        from: { x: was.x, z: was.z, yaw: wasYaw }, x: at.x, z: at.z, yaw, vx: still ? 0 : (at.x - was.x) / dt, vz: still ? 0 : (at.z - was.z) / dt, turn: still ? 0 : (yaw - wasYaw) / dt,
      };
    },

    settle(moved: TrafficBody, start: Pick<RoadBody, 'x' | 'z' | 'yaw' | 'vx' | 'vz'>, knocks: readonly Knock[]): boolean {
      const { vehicle } = moved, { body } = vehicle, rules = TRAFFIC_BODIES, spot = spotOf(track, moved.x, moved.z, vehicle.distance), was = place(body.position.z, body.position.x).heading;
      frameAlong(track, spot.distance, frame);
      const heading = headingAt(frame), side = { x: Math.cos(moved.yaw), z: -Math.sin(moved.yaw) };
      const crushed = knocks.some(({ force, nx, nz }) => force > (Math.abs(nx * side.x + nz * side.z) > rules.sideways ? rules.wreckFrom.side : rules.wreckFrom.square)), wrecked = crushed && !vehicle.flying;
      if (wrecked) setFlying(vehicle);
      if (!vehicle.flying) {
        vehicle.distance = spot.distance;
        vehicle.lateral = spot.lateral;
        vehicle.latVel += (moved.vx - start.vx) * frame.nx + (moved.vz - start.vz) * frame.nz;
        vehicle.pace = Math.max(0, vehicle.pace + ((moved.vx - start.vx) * frame.tx + (moved.vz - start.vz) * frame.tz) * vehicle.direction);
        vehicle.steerYaw = wrapAngle(moved.yaw - heading - base(vehicle));
        hold(vehicle);
        return false;
      }
      for (const { a, ax, az, bx, bz, pushX, pushZ, force } of knocks) {
        const mine = a === moved, x = mine ? ax : bx, z = mine ? az : bz, sign = (mine ? 1 : -1) / rules.kilograms, across = (pushX * frame.nx + pushZ * frame.nz) * sign, along = (pushX * frame.tx + pushZ * frame.tz) * sign;
        const point = vec(body.position.x + x * frame.nx + z * frame.nz, Math.min(rules.hitHeight, body.position.y), body.position.z + x * frame.tx + z * frame.tz);
        applyImpulse(body, point, vec(across, 0, along));
        body.velocity.y += Math.min(rules.liftMost, force * rules.lift);
      }
      body.position.x = spot.lateral;
      body.position.z = spot.distance;
      if (wrecked) setBodyYaw(body, wrapAngle(moved.yaw - heading - base(vehicle)));
      else turnBody(body, wrapAngle(moved.yaw - heading - start.yaw + was));
      body.resting = false;
      body.restSeconds = 0;
      vehicle.distance = spot.distance;
      vehicle.lateral = spot.lateral;
      return wrecked;
    },
  };
}

export type TrafficBodies = ReturnType<typeof createTrafficBodies>;
