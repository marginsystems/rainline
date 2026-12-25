import type { Quad, Solid, Triple } from './solid.ts';
import type { Stand } from './tower.ts';

export const MARK_KIND = { stone: 0, roof: 1, window: 2, clock: 3, letter: 4, wall: 5, cross: 6, iron: 7, sign: 8 } as const;

export const MARK_SHAPES = { side: [0.27, 0.73], round: 40, arch: 9, stroke: 0.2 } as const;

export type Flat = readonly [number, number];

export interface Paint {
  readonly kind: number;
  readonly colour: Triple;
  readonly foot?: number;
  readonly flood?: number;
  readonly warm?: number;
}

export interface MarkFrame {
  readonly solid: Solid;
  readonly stand: Stand;
  readonly key: Flat;
}

export interface Opening {
  readonly at: number;
  readonly wide: number;
  readonly spring: number;
}

const unit = ([x, y, z]: Triple): Triple => {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
};

const across = (a: Triple, b: Triple, c: Triple): Triple => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  return unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
};

function worldWay({ stand }: MarkFrame, [x, y, z]: Triple): Triple {
  const [ox, oz] = stand.at(0, 0), [px, pz] = stand.at(x, z);
  return [px - ox, y, pz - oz];
}

function tagOf(frame: MarkFrame, way: Triple, paint: Paint): Quad {
  const { side } = MARK_SHAPES, flat = Math.hypot(way[0], way[2]), toward = flat > 0.001 ? Math.max(0, (way[0] * frame.key[0] + way[2] * frame.key[1]) / flat) : 1;
  return [paint.foot ?? 0, (paint.flood ?? 0) * (side[0] + side[1] * toward), paint.kind, paint.warm ?? 0];
}

export function polygon(frame: MarkFrame, corners: readonly Triple[], uvs: readonly Flat[], paint: Paint, ways?: readonly Triple[]): void {
  const [a, b, c] = corners, { solid, stand } = frame;
  if (!a || !b || !c) return;
  const flat = across(a, b, c);
  for (let k = 1; k < corners.length - 1; k++) for (const i of [0, k, k + 1]) {
    const [x, y, z] = corners[i] ?? a, [px, pz] = stand.at(x, z), way = worldWay(frame, ways?.[i] ?? flat);
    solid.positions.push(px, y, pz);
    solid.normals.push(...way);
    solid.uvs.push(...(uvs[i] ?? [0, 0]));
    solid.tags.push(...tagOf(frame, way, paint));
    solid.colours.push(...paint.colour);
  }
}

const turned = (quarter: number, x: number, z: number): Flat => (quarter === 0 ? [x, z] : quarter === 1 ? [z, -x] : quarter === 2 ? [-x, -z] : [-z, x]);

export function panel(frame: MarkFrame, quarter: number, [left, right]: Flat, [low, high]: Flat, out: number, paint: Paint, uvs?: readonly Flat[]): void {
  const at = (x: number, y: number): Triple => {
    const [px, pz] = turned(quarter, x, out);
    return [px, y, pz];
  };
  polygon(frame, [at(left, low), at(right, low), at(right, high), at(left, high)], uvs ?? [[left, low], [right, low], [right, high], [left, high]], paint);
}

export function block(frame: MarkFrame, [x, y, z]: Triple, [wide, high, deep]: Triple, paint: Paint): void {
  const a = wide / 2, b = deep / 2, low = y - high / 2, top = y + high / 2, side = (corners: readonly Triple[], run: number): void => polygon(frame, corners, [[0, low], [run, low], [run, top], [0, top]], paint);
  side([[x - a, low, z + b], [x + a, low, z + b], [x + a, top, z + b], [x - a, top, z + b]], wide);
  side([[x + a, low, z + b], [x + a, low, z - b], [x + a, top, z - b], [x + a, top, z + b]], deep);
  side([[x + a, low, z - b], [x - a, low, z - b], [x - a, top, z - b], [x + a, top, z - b]], wide);
  side([[x - a, low, z - b], [x - a, low, z + b], [x - a, top, z + b], [x - a, top, z - b]], deep);
  polygon(frame, [[x - a, top, z + b], [x + a, top, z + b], [x + a, top, z - b], [x - a, top, z - b]], [[0, 0], [wide, 0], [wide, deep], [0, deep]], paint);
  polygon(frame, [[x - a, low, z - b], [x + a, low, z - b], [x + a, low, z + b], [x - a, low, z + b]], [[0, 0], [wide, 0], [wide, deep], [0, deep]], paint);
}

export const archHeight = (offset: number, { wide, spring }: Opening): number => spring + Math.sqrt(Math.max(0, (wide / 2) ** 2 - offset * offset));

export function arcade(frame: MarkFrame, quarter: number, half: number, [low, high]: Flat, openings: readonly Opening[], sill: number, deep: number, paint: Paint): void {
  const steps = MARK_SHAPES.arch, inside = (x: number, y: number, z: number): Triple => {
    const [px, pz] = turned(quarter, x, z);
    return [px, y, pz];
  };
  let left = -half;
  for (const opening of openings) {
    const from = opening.at - opening.wide / 2, to = opening.at + opening.wide / 2;
    panel(frame, quarter, [left, from], [low, high], half, paint);
    if (sill > low) panel(frame, quarter, [from, to], [low, sill], half, paint);
    for (let k = 0; k < steps; k++) {
      const a = from + opening.wide * k / steps, b = from + opening.wide * (k + 1) / steps, ya = archHeight(a - opening.at, opening), yb = archHeight(b - opening.at, opening);
      polygon(frame, [inside(a, ya, half), inside(b, yb, half), inside(b, high, half), inside(a, high, half)], [[a, ya], [b, yb], [b, high], [a, high]], paint);
      polygon(frame, [inside(a, ya, half - deep), inside(b, yb, half - deep), inside(b, yb, half), inside(a, ya, half)], [[a, 0], [b, 0], [b, deep], [a, deep]], paint);
    }
    polygon(frame, [inside(from, sill, half), inside(from, sill, half - deep), inside(from, opening.spring, half - deep), inside(from, opening.spring, half)], [[0, sill], [deep, sill], [deep, opening.spring], [0, opening.spring]], paint);
    polygon(frame, [inside(to, sill, half - deep), inside(to, sill, half), inside(to, opening.spring, half), inside(to, opening.spring, half - deep)], [[0, sill], [deep, sill], [deep, opening.spring], [0, opening.spring]], paint);
    left = to;
  }
  panel(frame, quarter, [left, half], [low, high], half, paint);
}

export function sweep(frame: MarkFrame, profile: readonly Flat[], paint: Paint, sides: number = MARK_SHAPES.round, runs = 1, smooth = true): void {
  const slope = (i: number): Flat => {
    const a = profile[Math.max(0, i - 1)] ?? [0, 0], b = profile[Math.min(profile.length - 1, i + 1)] ?? a, long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / long, -(b[0] - a[0]) / long];
  };
  for (let i = 0; i < profile.length - 1; i++) for (let k = 0; k < sides; k++) {
    const low = profile[i], top = profile[i + 1];
    if (!low || !top) continue;
    const a = (k + 0.5) / sides * Math.PI * 2, b = (k + 1.5) / sides * Math.PI * 2, at = (angle: number, [radius, y]: Flat): Triple => [Math.sin(angle) * radius, y, Math.cos(angle) * radius], way = (angle: number, [out, up]: Flat): Triple => unit([Math.sin(angle) * out, up, Math.cos(angle) * out]);
    const first = slope(i), second = slope(i + 1), run = (share: number): number => share / sides * runs;
    polygon(frame, [at(a, low), at(b, low), at(b, top), at(a, top)], [[run(k), low[1]], [run(k + 1), low[1]], [run(k + 1), top[1]], [run(k), top[1]]], paint, smooth ? [way(a, first), way(b, first), way(b, second), way(a, second)] : undefined);
  }
}

const T = MARK_SHAPES.stroke, slab = (left: number, low: number, right: number, high: number): Flat[] => [[left, low], [right, low], [right, high], [left, high]];

function ring(wide: number, cut: number): Flat[][] {
  const loop = (inset: number): Flat[] => {
    const c = cut - inset * 0.42, a = inset, b = wide - inset, top = 1 - inset;
    return [[a + c, a], [b - c, a], [b, a + c], [b, top - c], [b - c, top], [a + c, top], [a, top - c], [a, a + c]];
  }, outer = loop(0), inner = loop(T);
  return outer.map((from, i): Flat[] => [from, outer[(i + 1) % 8] ?? from, inner[(i + 1) % 8] ?? from, inner[i] ?? from]);
}

export interface Glyph {
  readonly wide: number;
  readonly strokes: readonly (readonly Flat[])[];
}

export const GLYPHS: Readonly<Record<string, Glyph>> = {
  A: { wide: 0.76, strokes: [[[0, 0], [0.21, 0], [0.45, 1], [0.27, 1]], [[0.55, 0], [0.76, 0], [0.49, 1], [0.31, 1]], slab(0.17, 0.22, 0.59, 0.37)] },
  B: { wide: 0.7, strokes: [slab(0, 0, T, 1), slab(T, 1 - T, 0.5, 1), slab(T, 0.42, 0.5, 0.6), slab(T, 0, 0.5, T), [[0.48, 0.5], [0.66, 0.6], [0.66, 0.88], [0.48, 1]], [[0.48, 0], [0.7, 0.12], [0.7, 0.42], [0.48, 0.54]]] },
  C: { wide: 0.76, strokes: ring(0.76, 0.22).filter((_, side) => side !== 2) },
  D: { wide: 0.76, strokes: [slab(0, 0, T, 1), slab(T, 0, 0.42, T), slab(T, 1 - T, 0.42, 1), ...ring(0.76, 0.22).slice(0, 5)] },
  E: { wide: 0.62, strokes: [slab(0, 0, T, 1), slab(T, 1 - T, 0.62, 1), slab(T, 0.41, 0.55, 0.59), slab(T, 0, 0.62, T)] },
  G: { wide: 0.78, strokes: [...ring(0.78, 0.22).filter((_, side) => side !== 2), slab(0.42, 0.36, 0.78, 0.52), slab(0.58, 0.2, 0.78, 0.36)] },
  H: { wide: 0.7, strokes: [slab(0, 0, T, 1), slab(0.5, 0, 0.7, 1), slab(T, 0.4, 0.5, 0.6)] },
  I: { wide: T, strokes: [slab(0, 0, T, 1)] },
  L: { wide: 0.6, strokes: [slab(0, 0, T, 1), slab(T, 0, 0.6, T)] },
  M: { wide: 0.88, strokes: [slab(0, 0, 0.19, 1), slab(0.69, 0, 0.88, 1), [[0.19, 0.68], [0.44, 0.24], [0.44, 0.56], [0.19, 1]], [[0.44, 0.24], [0.69, 0.68], [0.69, 1], [0.44, 0.56]]] },
  N: { wide: 0.76, strokes: [slab(0, 0, 0.19, 1), slab(0.57, 0, 0.76, 1), [[0.19, 0.7], [0.57, 0], [0.57, 0.3], [0.19, 1]]] },
  O: { wide: 0.78, strokes: ring(0.78, 0.22) },
  P: { wide: 0.68, strokes: [slab(0, 0, T, 1), slab(T, 1 - T, 0.5, 1), slab(T, 0.38, 0.5, 0.56), [[0.48, 0.38], [0.68, 0.5], [0.68, 0.87], [0.48, 1]]] },
  R: { wide: 0.7, strokes: [slab(0, 0, T, 1), slab(T, 1 - T, 0.52, 1), slab(T, 0.4, 0.52, 0.57), [[0.5, 0.4], [0.7, 0.52], [0.7, 0.86], [0.5, 1]], [[0.27, 0.4], [0.49, 0.4], [0.7, 0], [0.47, 0]]] },
  S: { wide: 0.68, strokes: [slab(0.08, 1 - T, 0.64, 1), [[0.1, 0.41], [0.2, 0.59], [0.2, 0.86], [0.08, 1], [0, 0.9], [0, 0.51]], slab(0.1, 0.41, 0.58, 0.59), [[0.58, 0.59], [0.48, 0.41], [0.48, 0.14], [0.6, 0], [0.68, 0.1], [0.68, 0.49]], slab(0.04, 0, 0.6, T)] },
  T: { wide: 0.68, strokes: [slab(0, 1 - T, 0.68, 1), slab(0.24, 0, 0.44, 1 - T)] },
  U: { wide: 0.74, strokes: [slab(0, 0.2, T, 1), slab(0.54, 0.2, 0.74, 1), [[0.16, 0], [0.58, 0], [0.74, 0.2], [0.54, 0.24], [0.2, 0.24], [0, 0.2]]] },
  V: { wide: 0.76, strokes: [[[0.27, 0], [0.45, 0], [0.21, 1], [0, 1]], [[0.31, 0], [0.49, 0], [0.76, 1], [0.55, 1]]] },
  Z: { wide: 0.66, strokes: [slab(0, 1 - T, 0.66, 1), slab(0, 0, 0.66, T), [[0, T], [0.24, T], [0.66, 1 - T], [0.42, 1 - T]]] },
};

export function wordWidth(word: string, gap: number): number {
  return [...word].reduce((sum, letter, i) => sum + (GLYPHS[letter]?.wide ?? 0) + (i > 0 ? gap : 0), 0);
}

const area = (points: readonly Flat[]): number => points.reduce((sum, [x, y], i) => {
  const [nx, ny] = points[(i + 1) % points.length] ?? [x, y];
  return sum + x * ny - nx * y;
}, 0);

export function lettering(frame: MarkFrame, word: string, { middle, low, tall, gap, out, deep }: { readonly middle: number; readonly low: number; readonly tall: number; readonly gap: number; readonly out: number; readonly deep: number }, front: Paint, side: Paint): Flat[] {
  const centres: Flat[] = [];
  let left = middle - wordWidth(word, gap) * tall / 2;
  for (const letter of word) {
    const glyph = GLYPHS[letter];
    if (!glyph) continue;
    for (const stroke of glyph.strokes) {
      const points = (area(stroke) < 0 ? [...stroke].reverse() : [...stroke]).map(([x, y]): Flat => [left + x * tall, low + y * tall]);
      polygon(frame, points.map(([x, y]): Triple => [x, y, out + deep]), points, front);
      points.forEach(([x, y], i) => {
        const [nx, ny] = points[(i + 1) % points.length] ?? [x, y];
        polygon(frame, [[x, y, out], [nx, ny, out], [nx, ny, out + deep], [x, y, out + deep]], [[0, 0], [1, 0], [1, deep], [0, deep]], side);
      });
    }
    centres.push([left + glyph.wide * tall / 2, low + tall / 2]);
    left += (glyph.wide + gap) * tall;
  }
  return centres;
}
