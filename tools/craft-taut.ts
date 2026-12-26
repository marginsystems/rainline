import { MeshoptSimplifier } from 'meshoptimizer';
import type { Skin } from './craft-cut.ts';

export const TAUT = {
  weld: 2e4,
  same: 0.94,
  edge: 0.022,
  thin: { error: 0.01, way: 1, was: 0.2, faces: 1500 },
  rounds: 7,
  beside: { seam: 0.006, beyond: 0.012, deep: 0.005, alike: 0.985, facing: 0.2 },
  hold: { joined: 4, free: 0.0005, given: 0.0005 },
  solve: { steps: 1200, least: 1e-8 },
  door: { behind: -0.915, above: 0.505, soft: 0.07 },
} as const;

export interface TautSkin {
  readonly place: number[];
  readonly way: number[];
  readonly was: number[];
  readonly shade: number[];
  readonly share: number[];
  readonly index: number[];
}

interface Cloth {
  readonly place: number[];
  readonly was: number[];
  readonly shade: number[];
  readonly given: boolean[];
  corners: number[];
}

type Spot = readonly [number, number, number];
export type Wanted = (place: Spot, way: Spot, shade: number) => boolean;

const ROW = 3;
const at3 = (list: ArrayLike<number>, i: number): Spot => [list[i * ROW] ?? 0, list[i * ROW + 1] ?? 0, list[i * ROW + 2] ?? 0];
const dot = ([ax, ay, az]: Spot, [bx, by, bz]: Spot): number => ax * bx + ay * by + az * bz;
const less = ([ax, ay, az]: Spot, [bx, by, bz]: Spot): Spot => [ax - bx, ay - by, az - bz];
const along = ([ax, ay, az]: Spot, [bx, by, bz]: Spot, far: number): Spot => [ax + bx * far, ay + by * far, az + bz * far];
const cross = ([ax, ay, az]: Spot, [bx, by, bz]: Spot): Spot => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
const unit = (way: Spot): Spot => along([0, 0, 0], way, 1 / Math.max(Math.hypot(...way), 1e-9));
const gap = (place: ArrayLike<number>, a: number, b: number): number => {
  const [ax, ay, az] = at3(place, a), [bx, by, bz] = at3(place, b);
  return Math.hypot(ax - bx, ay - by, az - bz);
};
const sideOf = (a: number, b: number): string => (a < b ? `${a} ${b}` : `${b} ${a}`);

export function welded(skins: readonly Skin[], wanted: Wanted): Cloth {
  const cloth: Cloth = { place: [], was: [], shade: [], given: [], corners: [] }, known = new Map<string, number[]>();
  for (const { place, way, shade, index } of skins) for (let i = 0; i + 2 < index.length; i += 3) {
    const ids = [index[i] ?? 0, index[i + 1] ?? 0, index[i + 2] ?? 0];
    if (!ids.every((id) => wanted(at3(place, id), at3(way, id), shade[id] ?? 1))) continue;
    const made = ids.map((id) => {
      const spot = at3(place, id), [x, y, z] = at3(way, id), key = spot.map((value) => Math.round(value * TAUT.weld)).join(' '), here = known.get(key) ?? [], old = here.find((other) => {
        const [ox, oy, oz] = at3(cloth.was, other);
        return ox * x + oy * y + oz * z > TAUT.same;
      }), next = cloth.shade.length;
      if (old !== undefined) return old;
      known.set(key, [...here, next]);
      cloth.place.push(...spot);
      cloth.was.push(x, y, z);
      cloth.shade.push(shade[id] ?? 1);
      cloth.given.push(true);
      return next;
    });
    if (new Set(made).size === 3) cloth.corners.push(...made);
  }
  return cloth;
}

export function refined(cloth: Cloth): Cloth {
  const { place, was, shade, given } = cloth;
  for (let round = 0; round < TAUT.rounds; round++) {
    const middles = new Map<string, number>(), { corners } = cloth, next: number[] = [];
    const middle = (a: number, b: number): number | null => {
      const key = sideOf(a, b), known = middles.get(key);
      if (known !== undefined) return known;
      if (gap(place, a, b) <= TAUT.edge) return null;
      const made = shade.length;
      for (const list of [place, was]) for (let k = 0; k < ROW; k++) list.push(((list[a * ROW + k] ?? 0) + (list[b * ROW + k] ?? 0)) / 2);
      shade.push(((shade[a] ?? 1) + (shade[b] ?? 1)) / 2);
      given.push(false);
      middles.set(key, made);
      return made;
    };
    for (let i = 0; i < corners.length; i += 3) {
      const ids = [corners[i] ?? 0, corners[i + 1] ?? 0, corners[i + 2] ?? 0] as const, cuts = [middle(ids[0], ids[1]), middle(ids[1], ids[2]), middle(ids[2], ids[0])] as const, count = cuts.filter((cut) => cut !== null).length;
      if (count === 0) {
        next.push(...ids);
        continue;
      }
      const turn = count === 1 ? cuts.findIndex((cut) => cut !== null) : count === 2 ? (cuts.findIndex((cut) => cut === null) + 1) % 3 : 0;
      const [a, b, c] = [0, 1, 2].map((k) => ids[(k + turn) % 3] ?? 0) as [number, number, number], [ab, bc, ca] = [0, 1, 2].map((k) => cuts[(k + turn) % 3] ?? -1) as [number, number, number];
      if (count === 1) next.push(a, ab, c, ab, b, c);
      else if (count === 3) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (gap(place, a, bc) < gap(place, ab, c)) next.push(ab, b, bc, a, ab, bc, a, bc, c);
      else next.push(ab, b, bc, a, ab, c, ab, bc, c);
    }
    cloth.corners = next;
    if (middles.size === 0) break;
  }
  return cloth;
}

type Side = readonly [number, number, number];

export function borderOf(corners: readonly number[]): readonly Side[] {
  const used = new Map<string, number>(), sides = corners.map((a, i): Side => {
    const first = i - i % 3;
    return [a, corners[first + (i + 1) % 3] ?? 0, corners[first + (i + 2) % 3] ?? 0];
  });
  for (const [a, b] of sides) used.set(sideOf(a, b), (used.get(sideOf(a, b)) ?? 0) + 1);
  return sides.filter(([a, b]) => used.get(sideOf(a, b)) === 1);
}

interface Face {
  readonly spots: readonly [Spot, Spot, Spot];
  readonly ways: readonly [Spot, Spot, Spot];
  readonly up: Spot;
  readonly wide: number;
  readonly from: number;
  readonly to: number;
}

function facesOf(skins: readonly Skin[], wanted: Wanted): readonly Face[] {
  const faces: Face[] = [];
  for (const { place, way, shade, index } of skins) for (let i = 0; i + 2 < index.length; i += 3) {
    const [a, b, c] = [index[i] ?? 0, index[i + 1] ?? 0, index[i + 2] ?? 0] as const;
    if (![a, b, c].some((id) => wanted(at3(place, id), at3(way, id), shade[id] ?? 1))) continue;
    const spots = [at3(place, a), at3(place, b), at3(place, c)] as const, over = cross(less(spots[1], spots[0]), less(spots[2], spots[0])), rows = spots.map(([, , z]) => z);
    faces.push({ spots, ways: [at3(way, a), at3(way, b), at3(way, c)], up: unit(over), wide: Math.max(Math.hypot(...over), 1e-12), from: Math.min(...rows), to: Math.max(...rows) });
  }
  return faces;
}

function wayBeside(faces: readonly Face[], spot: Spot, way: Spot): Spot | null {
  const { deep, facing } = TAUT.beside;
  let nearest: number = deep, found: Spot | null = null;
  for (const { spots: [a, b, c], ways, up, wide, from, to } of faces) {
    if (from > spot[2] + deep || to < spot[2] - deep) continue;
    const lean = dot(up, way), far = dot(up, less(a, spot)) / lean;
    if (lean < facing || Math.abs(far) > nearest) continue;
    const at = along(spot, way, far), wa = dot(cross(less(b, at), less(c, at)), up) / wide, wb = dot(cross(less(c, at), less(a, at)), up) / wide, wc = 1 - wa - wb;
    if (Math.min(wa, wb, wc) < -1e-3) continue;
    nearest = Math.abs(far);
    found = unit(along(along(along([0, 0, 0], ways[0], wa), ways[1], wb), ways[2], wc));
  }
  return found;
}

export function joinedTo({ place, was }: Pick<Cloth, 'place' | 'was'>, border: readonly Side[], skins: readonly Skin[], wanted: Wanted): ReadonlyMap<number, Spot> {
  const faces = facesOf(skins, wanted), sums = new Map<number, Spot>(), { seam, beyond, alike } = TAUT.beside;
  for (const [a, b, over] of border) {
    const middle = along(at3(place, a), less(at3(place, b), at3(place, a)), 0.5), way = unit(along(at3(was, a), at3(was, b), 1)), out = unit(cross(less(at3(place, b), at3(place, a)), way)), away = dot(out, less(at3(place, over), middle)) > 0 ? -1 : 1;
    const probe = (reach: number): Spot | null => wayBeside(faces, along(middle, out, away * reach), way), atSeam = probe(seam), goesOn = probe(beyond);
    if (!atSeam || !goesOn || dot(atSeam, way) <= alike || dot(goesOn, way) <= alike) continue;
    for (const id of [a, b]) sums.set(id, along(sums.get(id) ?? [0, 0, 0], atSeam, 1));
  }
  return new Map([...sums].map(([id, sum]) => [id, unit(sum)]));
}

interface Web {
  readonly from: Int32Array;
  readonly to: Int32Array;
  readonly share: Float64Array;
}

function webOf({ place, corners, shade }: Cloth): Web {
  const count = shade.length, near = Array.from({ length: count }, () => new Map<number, number>()), add = (a: number, b: number, weight: number): void => {
    near[a]?.set(b, (near[a]?.get(b) ?? 0) + weight);
    near[b]?.set(a, (near[b]?.get(a) ?? 0) + weight);
  };
  for (let i = 0; i < corners.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = corners[i + k] ?? 0, b = corners[i + (k + 1) % 3] ?? 0, c = corners[i + (k + 2) % 3] ?? 0, ab = gap(place, a, b), bc = gap(place, b, c), ca = gap(place, c, a), half = (ab + bc + ca) / 2, area = Math.sqrt(Math.max(half * (half - ab) * (half - bc) * (half - ca), 1e-14));
    add(a, b, Math.max((bc * bc + ca * ca - ab * ab) / (8 * area), 0.05));
  }
  const total = near.reduce((sum, list) => sum + list.size, 0), web: Web = { from: new Int32Array(count + 1), to: new Int32Array(total), share: new Float64Array(total) };
  let at = 0;
  near.forEach((list, i) => {
    const sum = [...list.values()].reduce((all, weight) => all + weight, 0);
    for (const [other, weight] of list) {
      web.to[at] = other;
      web.share[at] = weight / sum;
      at += 1;
    }
    web.from[i + 1] = at;
  });
  return web;
}

function bend({ from, to, share }: Web, values: Float64Array, into: Float64Array): void {
  for (let i = 0; i < values.length; i++) {
    let sum = -(values[i] ?? 0);
    for (let k = from[i] ?? 0; k < (from[i + 1] ?? 0); k++) sum += (share[k] ?? 0) * (values[to[k] ?? 0] ?? 0);
    into[i] = sum;
  }
}

function unbend({ from, to, share }: Web, values: Float64Array, into: Float64Array): void {
  for (let i = 0; i < values.length; i++) into[i] = -(values[i] ?? 0);
  for (let i = 0; i < values.length; i++) for (let k = from[i] ?? 0; k < (from[i + 1] ?? 0); k++) into[to[k] ?? 0] = (into[to[k] ?? 0] ?? 0) + (share[k] ?? 0) * (values[i] ?? 0);
}

const inner = (a: Float64Array, b: Float64Array): number => a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);

export function relaxed(web: Web, hold: Float64Array, wanted: Float64Array): Float64Array {
  const count = wanted.length, found = Float64Array.from(wanted), curve = new Float64Array(count), pull = new Float64Array(count), force = (of: Float64Array): Float64Array => {
    bend(web, of, curve);
    unbend(web, curve, pull);
    return pull.map((value, i) => value + (hold[i] ?? 0) * (of[i] ?? 0));
  };
  const first = force(found), left = first.map((value, i) => (hold[i] ?? 0) * (wanted[i] ?? 0) - value), go = Float64Array.from(left);
  let size = inner(left, left);
  for (let step = 0; step < TAUT.solve.steps && size > TAUT.solve.least; step++) {
    const pushed = force(go), share = size / Math.max(inner(go, pushed), 1e-30);
    for (let i = 0; i < count; i++) {
      found[i] = (found[i] ?? 0) + share * (go[i] ?? 0);
      left[i] = (left[i] ?? 0) - share * (pushed[i] ?? 0);
    }
    const now = inner(left, left), kept = now / size;
    for (let i = 0; i < count; i++) go[i] = (left[i] ?? 0) + kept * (go[i] ?? 0);
    size = now;
  }
  return found;
}

export const besideDoor = ([, y, z]: Spot): number => {
  const { behind, above, soft } = TAUT.door, open = Math.min(Math.max(behind - z, y - above, 0) / soft, 1);
  return open * open * (3 - 2 * open);
};

export interface TautPlan {
  readonly around?: readonly Skin[];
  readonly wanted?: Wanted;
  readonly share?: (place: Spot) => number;
}

export function tautSkin(skins: readonly Skin[], { around = [], wanted = () => true, share: shareAt = () => 1 }: TautPlan = {}): TautSkin {
  const { hold } = TAUT, cloth = refined(welded(skins, wanted)), { place, was, shade, given, corners } = cloth, count = shade.length, border = borderOf(corners), web = webOf(cloth), joined = joinedTo(cloth, border, around, wanted), edge = new Set(border.flatMap(([a, b]) => [a, b]));
  const held = Float64Array.from({ length: count }, (_, i) => (joined.has(i) ? hold.joined : edge.has(i) ? hold.free : given[i] ? hold.given : 0)), old = Array.from({ length: count }, (_, i) => unit(at3(was, i)));
  const axes = [0, 1, 2].map((k) => relaxed(web, held, Float64Array.from(old, (way, i) => (joined.get(i) ?? way)[k] ?? 0))), share = Array.from({ length: count }, (_, i) => shareAt(at3(place, i)));
  const index: number[] = [];
  for (let i = 0; i < corners.length; i += 3) {
    const face = [corners[i] ?? 0, corners[i + 1] ?? 0, corners[i + 2] ?? 0];
    if (face.some((id) => (share[id] ?? 0) > 0)) index.push(...face);
  }
  return { place, way: old.flatMap((_, i) => [...unit([axes[0]?.[i] ?? 0, axes[1]?.[i] ?? 0, axes[2]?.[i] ?? 0])]), was: old.flatMap((way) => [...way]), shade, share, index };
}

export function thinnedSkin(skin: TautSkin, faces: number): TautSkin {
  const { error, way, was } = TAUT.thin, place = Float32Array.from(skin.place), count = skin.shade.length, notes = new Float32Array(count * 6), scale = MeshoptSimplifier.getScale(place, 3);
  for (let i = 0; i < count; i++) notes.set([...at3(skin.way, i), ...at3(skin.was, i)], i * 6);
  const [index] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(skin.index), place, 3, notes, 6, [way, way, way, was, was, was].map((weight) => weight / scale), null, faces * 3, error / scale);
  return { ...skin, index: [...index] };
}
