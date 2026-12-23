import { HULL_SIDES, type HullSides } from './hulls.ts';

export const HULL = {
  metresPerUnit: 1 / 1000,
  stride: 0.08,
  mostStrides: 40,
  halvings: 12,
  patchSkin: 0.022,
  touch: 0.00005,
  sameCorner: 0.000001,
  fallback: 'strada',
} as const;

export interface Pose {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export interface HullPiece {
  readonly count: number;
  readonly xs: Float64Array;
  readonly zs: Float64Array;
  readonly nx: Float64Array;
  readonly nz: Float64Array;
  readonly reach: Float64Array;
  readonly inner: Uint8Array;
  lowX: number;
  highX: number;
  lowZ: number;
  highZ: number;
}

export interface CarHull {
  readonly pieces: readonly HullPiece[];
  readonly moved: readonly HullPiece[];
  readonly radius: number;
  readonly halfWidth: number;
  readonly front: number;
  readonly rear: number;
  readonly tall: number;
}

export interface Overlap {
  readonly nx: number;
  readonly nz: number;
  readonly depth: number;
}

export interface Touch extends Overlap {
  readonly share: number;
}

type Corner = readonly [x: number, z: number];

const blank = (count: number): HullPiece => ({
  count, xs: new Float64Array(count), zs: new Float64Array(count), nx: new Float64Array(count), nz: new Float64Array(count), reach: new Float64Array(count), inner: new Uint8Array(count), lowX: 0, highX: 0, lowZ: 0, highZ: 0,
});

function place(piece: HullPiece, x: number, z: number, sin: number, cos: number, out: HullPiece): HullPiece {
  const { count, xs, zs, nx, nz } = piece;
  let lowX = Number.POSITIVE_INFINITY, highX = Number.NEGATIVE_INFINITY, lowZ = Number.POSITIVE_INFINITY, highZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < count; i++) {
    const px = xs[i] ?? 0, pz = zs[i] ?? 0, wx = x + px * cos + pz * sin, wz = z - px * sin + pz * cos;
    out.xs[i] = wx;
    out.zs[i] = wz;
    if (wx < lowX) lowX = wx;
    if (wx > highX) highX = wx;
    if (wz < lowZ) lowZ = wz;
    if (wz > highZ) highZ = wz;
  }
  for (let i = 0; i < count; i++) {
    const qx = nx[i] ?? 0, qz = nz[i] ?? 0, wx = qx * cos + qz * sin, wz = -qx * sin + qz * cos;
    out.nx[i] = wx;
    out.nz[i] = wz;
    out.reach[i] = wx * (out.xs[i] ?? 0) + wz * (out.zs[i] ?? 0);
  }
  out.lowX = lowX;
  out.highX = highX;
  out.lowZ = lowZ;
  out.highZ = highZ;
  return out;
}

export function pieceOf(corners: readonly Corner[], isInner: (a: Corner, b: Corner) => boolean = () => false): HullPiece {
  const kept = corners.filter((a, i) => {
    const b = corners[(i + 1) % corners.length] ?? a;
    return Math.hypot(b[0] - a[0], b[1] - a[1]) > HULL.sameCorner;
  }), piece = blank(kept.length);
  kept.forEach((a, i) => {
    const b = kept[(i + 1) % kept.length] ?? a, dx = b[0] - a[0], dz = b[1] - a[1], long = Math.hypot(dx, dz) || 1;
    piece.xs[i] = a[0];
    piece.zs[i] = a[1];
    piece.nx[i] = dz / long;
    piece.nz[i] = -dx / long;
    piece.inner[i] = isInner(a, b) ? 1 : 0;
  });
  return place(piece, 0, 0, 0, 1, piece);
}

export function hullOfPieces(pieces: readonly HullPiece[], tall: number): CarHull {
  let radius = 0, halfWidth = 0, front = 0, rear = 0;
  for (const piece of pieces) {
    for (let i = 0; i < piece.count; i++) radius = Math.max(radius, Math.hypot(piece.xs[i] ?? 0, piece.zs[i] ?? 0));
    halfWidth = Math.max(halfWidth, piece.highX, -piece.lowX);
    front = Math.max(front, piece.highZ);
    rear = Math.min(rear, piece.lowZ);
  }
  return { pieces, moved: pieces.map((piece) => ({ ...blank(piece.count), inner: piece.inner })), radius, halfWidth, front, rear, tall };
}

export function hullOf({ tall, sides }: HullSides): CarHull {
  const scale = HULL.metresPerUnit, last = sides.length - 1;
  return hullOfPieces(sides.map((side, at) => {
    const right = side.map(([x, z]): Corner => [x * scale, z * scale]), left = right.map(([x, z]): Corner => [-x, z]).reverse(), rear = right[0]?.[1] ?? 0, front = right[right.length - 1]?.[1] ?? 0;
    return pieceOf([...right, ...left], (a, b) => a[1] === b[1] && ((a[1] === front && at < last) || (a[1] === rear && at > 0)));
  }), tall * scale);
}

const built = new Map<string, CarHull>();

export function carHull(id: string): CarHull {
  const ready = built.get(id);
  if (ready) return ready;
  const sides = HULL_SIDES[id];
  if (!sides && id === HULL.fallback) throw new Error(`No outline for ${id}`);
  const hull = sides ? hullOf(sides) : carHull(HULL.fallback);
  built.set(id, hull);
  return hull;
}

export function reachAlong(hull: CarHull, yaw: number, nx: number, nz: number): number {
  const sin = Math.sin(yaw), cos = Math.cos(yaw), ax = nx * cos - nz * sin, az = nx * sin + nz * cos;
  let most = Number.NEGATIVE_INFINITY;
  for (const { count, xs, zs } of hull.pieces) for (let i = 0; i < count; i++) most = Math.max(most, (xs[i] ?? 0) * ax + (zs[i] ?? 0) * az);
  return most;
}

const apart = (a: HullPiece, b: HullPiece): boolean => a.lowX >= b.highX || a.highX <= b.lowX || a.lowZ >= b.highZ || a.highZ <= b.lowZ;
const least = { depth: 0, nx: 0, nz: 0 };

function axes(of: HullPiece, against: HullPiece, sign: number): boolean {
  const { count, nx, nz, reach, inner } = of, { count: corners, xs, zs } = against;
  for (let i = 0; i < count; i++) {
    const ax = nx[i] ?? 0, az = nz[i] ?? 0;
    let nearest = Number.POSITIVE_INFINITY;
    for (let k = 0; k < corners; k++) {
      const along = ax * (xs[k] ?? 0) + az * (zs[k] ?? 0);
      if (along < nearest) nearest = along;
    }
    const depth = (reach[i] ?? 0) - nearest;
    if (depth <= 0) return false;
    if (inner[i] === 1 || depth >= least.depth) continue;
    least.depth = depth;
    least.nx = ax * sign;
    least.nz = az * sign;
  }
  return true;
}

interface Relative {
  readonly x: number;
  readonly z: number;
  readonly sin: number;
  readonly cos: number;
}

function relative(ax: number, az: number, aYaw: number, b: Pose): Relative {
  const sin = Math.sin(b.yaw), cos = Math.cos(b.yaw), dx = ax - b.x, dz = az - b.z;
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos, sin: Math.sin(aYaw - b.yaw), cos: Math.cos(aYaw - b.yaw) };
}

export function overlapOf(a: CarHull, at: Pose, b: CarHull, bt: Pose): Overlap | null {
  if ((at.x - bt.x) ** 2 + (at.z - bt.z) ** 2 >= (a.radius + b.radius) ** 2) return null;
  const { x, z, sin, cos } = relative(at.x, at.z, at.yaw, bt);
  let depth = 0, wx = 0, wz = 0;
  for (let i = 0; i < a.pieces.length; i++) {
    const own = a.pieces[i], into = a.moved[i];
    if (!own || !into) continue;
    const piece = place(own, x, z, sin, cos, into);
    for (const rest of b.pieces) {
      if (apart(piece, rest)) continue;
      least.depth = Number.POSITIVE_INFINITY;
      if (!axes(rest, piece, 1) || !axes(piece, rest, -1) || !Number.isFinite(least.depth) || least.depth <= depth) continue;
      depth = least.depth;
      wx = least.nx;
      wz = least.nz;
    }
  }
  if (depth <= 0) return null;
  const turnSin = Math.sin(bt.yaw), turnCos = Math.cos(bt.yaw);
  return { nx: wx * turnCos + wz * turnSin, nz: -wx * turnSin + wz * turnCos, depth };
}

const boxes = new WeakMap<CarHull, CarHull>();

function boxOf(hull: CarHull): CarHull {
  const ready = boxes.get(hull);
  if (ready) return ready;
  const { halfWidth, front, rear, tall } = hull, box = hullOfPieces([pieceOf([[halfWidth, rear], [halfWidth, front], [-halfWidth, front], [-halfWidth, rear]])], tall);
  boxes.set(hull, box);
  return box;
}

export const wayOut = (a: CarHull, at: Pose, b: CarHull, bt: Pose): Overlap | null => overlapOf(a, at, b, bt) && overlapOf(boxOf(a), at, boxOf(b), bt);

export const between = (from: Pose, to: Pose, share: number): Pose => ({ x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share, yaw: from.yaw + (to.yaw - from.yaw) * share });

export function firstTouch(a: CarHull, aFrom: Pose, aTo: Pose, b: CarHull, bFrom: Pose, bTo: Pose): Touch | null {
  const startX = aFrom.x - bFrom.x, startZ = aFrom.z - bFrom.z, moveX = aTo.x - bTo.x - startX, moveZ = aTo.z - bTo.z - startZ, length2 = moveX * moveX + moveZ * moveZ;
  const nearest = length2 > 0 ? Math.min(1, Math.max(0, -(startX * moveX + startZ * moveZ) / length2)) : 0, room = a.radius + b.radius;
  if ((startX + moveX * nearest) ** 2 + (startZ + moveZ * nearest) ** 2 >= room * room) return null;
  const at = (share: number): Overlap | null => {
    const found = overlapOf(a, between(aFrom, aTo, share), b, between(bFrom, bTo, share));
    return found && found.depth > HULL.touch ? found : null;
  };
  const already = at(0);
  if (already) return { ...already, share: 0 };
  const travel = Math.sqrt(length2) + a.radius * Math.abs(aTo.yaw - aFrom.yaw) + b.radius * Math.abs(bTo.yaw - bFrom.yaw), strides = Math.min(HULL.mostStrides, Math.max(1, Math.ceil(travel / HULL.stride)));
  for (let i = 1; i <= strides; i++) {
    const met = at(i / strides);
    if (!met) continue;
    let clear = (i - 1) / strides, held = i / strides, hit = met;
    for (let k = 0; k < HULL.halvings; k++) {
      const middle = (clear + held) / 2, found = at(middle);
      if (found) { held = middle; hit = found; } else clear = middle;
    }
    return { ...hit, share: clear };
  }
  return null;
}

function clipped(piece: HullPiece, other: HullPiece): Corner[] {
  let shape = Array.from(piece.xs, (x, i): Corner => [x, piece.zs[i] ?? 0]);
  for (let i = 0; i < other.count && shape.length > 0; i++) {
    const nx = other.nx[i] ?? 0, nz = other.nz[i] ?? 0, reach = other.reach[i] ?? 0, inside = ([x, z]: Corner): number => reach - nx * x - nz * z, whole = shape;
    shape = whole.flatMap((p, k) => {
      const q = whole[(k + 1) % whole.length] ?? p, dp = inside(p), dq = inside(q), kept: Corner[] = dp >= 0 ? [p] : [];
      if (dp >= 0 === dq >= 0) return kept;
      const t = dp / (dp - dq);
      return [...kept, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]];
    });
  }
  return shape;
}

export function touchingMiddle(a: CarHull, at: Pose, b: CarHull, bt: Pose, { nx, nz, depth }: Overlap): { readonly x: number; readonly z: number } {
  const lean = Math.max(0, HULL.patchSkin - depth), { x, z, sin, cos } = relative(at.x - nx * lean, at.z - nz * lean, at.yaw, bt);
  let area = 0, px = 0, pz = 0;
  for (let i = 0; i < a.pieces.length; i++) {
    const own = a.pieces[i], into = a.moved[i];
    if (!own || !into) continue;
    const piece = place(own, x, z, sin, cos, into);
    for (const rest of b.pieces) {
      if (apart(piece, rest)) continue;
      const shape = clipped(piece, rest), first = shape[0];
      if (!first) continue;
      for (let k = 1; k + 1 < shape.length; k++) {
        const p = shape[k] ?? first, q = shape[k + 1] ?? first, patch = Math.abs((p[0] - first[0]) * (q[1] - first[1]) - (p[1] - first[1]) * (q[0] - first[0]));
        area += patch;
        px += patch * (first[0] + p[0] + q[0]) / 3;
        pz += patch * (first[1] + p[1] + q[1]) / 3;
      }
    }
  }
  const turnSin = Math.sin(bt.yaw), turnCos = Math.cos(bt.yaw), lx = area > 0 ? px / area : x / 2, lz = area > 0 ? pz / area : z / 2;
  return { x: bt.x + lx * turnCos + lz * turnSin, z: bt.z - lx * turnSin + lz * turnCos };
}
