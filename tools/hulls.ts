import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { openPack } from '../src/world/mirage/pack.ts';
import { RIVAL_PACK, type RivalNote } from '../src/world/rival-pack.ts';
import { readSolids } from './coast/kit.ts';

export const MEASURE = {
  band: [0.2, 0.9],
  slice: 0.01,
  bump: 0.38,
  wanted: 0.012,
  most: 7,
  split: 0.04,
  jump: 0.012,
  chord: 0.003,
  models: 'public/models',
  traffic: 'public/models/traffic',
  strada: 'rival.bin',
  player: 'strada.glb',
  to: 'sim/world/hulls.ts',
} as const;

export type Point = readonly [across: number, along: number];

export interface Outline {
  readonly from: number;
  readonly half: readonly number[];
  readonly rear: number;
  readonly front: number;
  readonly tall: number;
}

type Corner = readonly [x: number, y: number, z: number];

export interface Soup {
  readonly position: ArrayLike<number>;
  readonly index: ArrayLike<number>;
  readonly stride: number;
  readonly scale: number;
  readonly at?: Corner;
}

function cut(shape: readonly Corner[], level: number, side: number): Corner[] {
  return shape.flatMap((a, i) => {
    const b = shape[(i + 1) % shape.length] ?? a, da = (a[1] - level) * side, db = (b[1] - level) * side, kept: Corner[] = da >= 0 ? [a] : [];
    if (da >= 0 === db >= 0) return kept;
    const t = da / (da - db);
    return [...kept, [a[0] + (b[0] - a[0]) * t, level, a[2] + (b[2] - a[2]) * t]];
  });
}

export function outlineOf(soups: readonly Soup[]): Outline {
  const widest = new Map<number, number>(), [low, high] = MEASURE.band;
  let rear = Number.POSITIVE_INFINITY, front = Number.NEGATIVE_INFINITY, tall = 0;
  const reach = (at: number, x: number): void => { widest.set(at, Math.max(widest.get(at) ?? 0, Math.abs(x))); };
  for (const { position, index, stride, scale, at: [left, up, ahead] = [0, 0, 0] } of soups) {
    const corner = (i: number): Corner => {
      const at = (index[i] ?? 0) * stride;
      return [(position[at] ?? 0) * scale + left, (position[at + 1] ?? 0) * scale + up, (position[at + 2] ?? 0) * scale + ahead];
    };
    for (let i = 0; i < index.length; i += 3) {
      const triangle = [corner(i), corner(i + 1), corner(i + 2)];
      for (const [, y] of triangle) tall = Math.max(tall, y);
      const shape = cut(cut(triangle, low, 1), high, -1);
      shape.forEach(([ax, , az], k) => {
        const [bx, , bz] = shape[(k + 1) % shape.length] ?? [ax, 0, az];
        rear = Math.min(rear, az);
        front = Math.max(front, az);
        for (let at = Math.ceil(Math.min(az, bz) / MEASURE.slice); at <= Math.floor(Math.max(az, bz) / MEASURE.slice); at++) reach(at, az === bz ? Math.max(Math.abs(ax), Math.abs(bx)) : ax + (bx - ax) * (at * MEASURE.slice - az) / (bz - az));
      });
    }
  }
  const from = Math.ceil(rear / MEASURE.slice), count = Math.floor(front / MEASURE.slice) - from + 1;
  return { from, half: opened(Array.from({ length: count }, (_, i) => widest.get(from + i) ?? 0)), rear, front, tall };
}

function opened(half: readonly number[]): number[] {
  const reach = Math.round(MEASURE.bump / 2 / MEASURE.slice), sweep = (values: readonly number[], pick: (...near: number[]) => number): number[] => values.map((_, i) => pick(...values.slice(Math.max(0, i - reach), i + reach + 1)));
  return sweep(sweep(half, Math.min), Math.max);
}

function envelope(points: readonly Point[]): Point[] {
  const kept: Point[] = [];
  for (const point of points) {
    for (let a = kept[kept.length - 2], b = kept[kept.length - 1]; a && b && (b[1] - a[1]) * (point[0] - a[0]) >= (b[0] - a[0]) * (point[1] - a[1]); a = kept[kept.length - 2], b = kept[kept.length - 1]) kept.pop();
    kept.push(point);
  }
  return kept;
}

const chordGap = (a: Point, b: Point, p: Point): number => Math.abs((b[1] - a[1]) * (p[0] - a[0]) - (b[0] - a[0]) * (p[1] - a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);

function thinned(points: readonly Point[]): Point[] {
  const first = points[0], last = points[points.length - 1];
  if (!first || !last || points.length < 3) return [...points];
  let far = 0, at = 0;
  points.forEach((point, i) => {
    const gap = chordGap(first, last, point);
    if (gap > far) { far = gap; at = i; }
  });
  return far <= MEASURE.chord ? [first, last] : [...thinned(points.slice(0, at + 1)), ...thinned(points.slice(at)).slice(1)];
}

export function widthAt(points: readonly Point[], along: number): number {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (a && b && along >= a[1] && along <= b[1]) return b[1] === a[1] ? Math.max(a[0], b[0]) : a[0] + (b[0] - a[0]) * (along - a[1]) / (b[1] - a[1]);
  }
  return 0;
}

const segmentGap = ([ax, az]: Point, [bx, bz]: Point, [px, pz]: Point): number => {
  const dx = bx - ax, dz = bz - az, share = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * share, pz - az - dz * share);
};

const chainGap = (chain: readonly Point[], point: Point): number => chain.reduce((least, a, i) => Math.min(least, segmentGap(a, chain[i + 1] ?? a, point)), Number.POSITIVE_INFINITY);

function profile({ from, half, rear, front }: Outline): Point[] {
  return [[half[0] ?? 0, rear], ...half.map((x, i): Point => [x, (from + i) * MEASURE.slice]), [half[half.length - 1] ?? 0, front]];
}

function marksOf(points: readonly Point[]): number[] {
  const marks = [0], step = Math.round(MEASURE.split / MEASURE.slice);
  for (let i = 1; i < points.length - 1; i++) {
    const jump = Math.max(Math.abs((points[i]?.[0] ?? 0) - (points[i - 1]?.[0] ?? 0)), Math.abs((points[i + 1]?.[0] ?? 0) - (points[i]?.[0] ?? 0)));
    if (i % step === 0 || jump > MEASURE.jump) marks.push(i);
  }
  return [...marks, points.length - 1];
}

interface Plan {
  readonly worst: number;
  readonly cuts: readonly number[];
}

export function fitPieces(outline: Outline): Point[][] {
  const points = profile(outline), marks = marksOf(points), last = marks.length - 1;
  const miss = marks.map((from, a) => marks.map((to, b) => {
    if (b <= a) return Number.POSITIVE_INFINITY;
    const part = points.slice(from, to + 1), chain = envelope(part);
    return part.reduce((most, point) => Math.max(most, chainGap(chain, point)), 0);
  }));
  let plans: Plan[] = marks.map((_, b): Plan => ({ worst: miss[0]?.[b] ?? Number.POSITIVE_INFINITY, cuts: [] }));
  for (let pieces = 2; pieces <= MEASURE.most && (plans[last]?.worst ?? 0) > MEASURE.wanted; pieces++) {
    plans = marks.map((_, b) => plans.reduce((best, plan, a) => {
      const worst = Math.max(plan.worst, miss[a]?.[b] ?? Number.POSITIVE_INFINITY);
      return worst < best.worst ? { worst, cuts: [...plan.cuts, a] } : best;
    }, plans[b] ?? { worst: Number.POSITIVE_INFINITY, cuts: [] }));
  }
  const edges = [0, ...(plans[last]?.cuts ?? []), last].map((mark) => marks[mark] ?? 0);
  return edges.slice(1).map((to, i) => thinned(envelope(points.slice(edges[i], to + 1))));
}

export function misfit(pieces: readonly (readonly Point[])[], outline: Outline): { readonly outside: number; readonly inside: number } {
  let outside = 0, inside = 0;
  for (const point of profile(outline)) {
    const gap = pieces.reduce((least, piece) => Math.min(least, chainGap(piece, point)), Number.POSITIVE_INFINITY), covered = pieces.some((piece) => widthAt(piece, point[1]) >= point[0]);
    if (covered) outside = Math.max(outside, gap);
    else inside = Math.max(inside, gap);
  }
  return { outside, inside };
}

function packSoups(path: string): Soup[] {
  const raw = readFileSync(path), bytes = Uint8Array.from(raw[0] === 0x1f ? gunzipSync(raw) : raw), pack = openPack<RivalNote>(bytes.buffer, MeshoptDecoder), { pieces, hubs } = pack.note;
  return pieces.map(({ name, part }) => ({ position: pack.part(`${name}-place`), index: pack.part(`${name}-index`), stride: 4, scale: RIVAL_PACK.metresPerUnit, ...(part === 'body' ? {} : { at: hubs[part] }) }));
}

export async function measureFile(path: string): Promise<Outline> {
  await MeshoptDecoder.ready;
  return outlineOf(path.endsWith('.bin') ? packSoups(path) : readSolids(path).map(({ position, index }) => ({ position, index, stride: 3, scale: 1 })));
}

export function hullFiles(): ReadonlyMap<string, string> {
  const rivals = readdirSync(MEASURE.models).filter((name) => /^rival-.+\.bin$/.test(name)).sort(), traffic = readdirSync(MEASURE.traffic).filter((name) => name.endsWith('.glb')).sort();
  return new Map([
    ['player', `${MEASURE.models}/${MEASURE.player}`], ['strada', `${MEASURE.models}/${MEASURE.strada}`],
    ...rivals.map((name): [string, string] => [basename(name, '.bin').slice('rival-'.length), `${MEASURE.models}/${name}`]),
    ...traffic.map((name): [string, string] => [basename(name, '.glb'), `${MEASURE.traffic}/${name}`]),
  ]);
}

const millimetres = (metres: number): number => Math.round(metres * 1000);

if (process.argv[1]?.endsWith('tools/hulls.ts')) {
  const rows: string[] = [];
  for (const [id, path] of hullFiles()) {
    const outline = await measureFile(path), pieces = fitPieces(outline), { outside, inside } = misfit(pieces, outline);
    rows.push(`  '${id}': { tall: ${millimetres(outline.tall)}, sides: [\n${pieces.map((piece) => `    [${piece.map(([x, z]) => `[${millimetres(x)}, ${millimetres(z)}]`).join(', ')}],`).join('\n')}\n  ] },`);
    console.log(id.padEnd(10), 'pieces', pieces.length, 'points', pieces.map((piece) => piece.length).join('+'), 'half width', Math.max(...outline.half).toFixed(3), 'rear', outline.rear.toFixed(3), 'front', outline.front.toFixed(3), 'tall', outline.tall.toFixed(2), `outside ${(outside * 1000).toFixed(1)} mm`, `inside ${(inside * 1000).toFixed(1)} mm`);
  }
  writeFileSync(MEASURE.to, `export interface HullSides {\n  readonly tall: number;\n  readonly sides: readonly (readonly (readonly [across: number, along: number])[])[];\n}\n\nexport const HULL_SIDES: Readonly<Record<string, HullSides>> = {\n${rows.join('\n')}\n};\n`);
}
