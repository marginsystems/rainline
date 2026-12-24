import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { GL, GLB } from './parcels.ts';

export const LOOSE = { weld: 2e-4, step: 0.01, cell: 0.03, gap: 0.008, skipped: 'Far' } as const;

type Spot = readonly [x: number, y: number, z: number];

export interface Surface {
  readonly name: string;
  readonly points: ArrayLike<number>;
  readonly index: ArrayLike<number>;
}

export interface LoosePart {
  readonly name: string;
  readonly triangles: number;
  readonly low: Spot;
  readonly high: Spot;
  readonly gap: number;
}

interface Head {
  readonly meshes: readonly { readonly name?: string; readonly primitives: readonly { readonly attributes: { readonly POSITION: number }; readonly indices: number }[] }[];
  readonly accessors: readonly { readonly bufferView: number; readonly byteOffset?: number; readonly componentType: number; readonly count: number }[];
  readonly bufferViews: readonly { readonly byteOffset?: number; readonly byteStride?: number }[];
}

const HEAD = GLB.header + GLB.chunk;

export function surfacesOf(file: Uint8Array): Surface[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength), size = view.getUint32(GLB.header, true), head = JSON.parse(new TextDecoder().decode(file.subarray(HEAD, HEAD + size))) as Head;
  const rows = (at: number, wide: number): number[] => {
    const accessor = head.accessors[at], held = head.bufferViews[accessor?.bufferView ?? -1];
    if (!accessor || !held) throw new Error('A model is missing an attribute');
    const from = HEAD + GLB.chunk + size + (held.byteOffset ?? 0) + (accessor.byteOffset ?? 0), each = accessor.componentType === GL.float || accessor.componentType === GL.long ? 4 : 2, step = held.byteStride ?? each * wide;
    return Array.from({ length: accessor.count * wide }, (_, i) => {
      const place = from + Math.floor(i / wide) * step + i % wide * each;
      return accessor.componentType === GL.float ? view.getFloat32(place, true) : each === 4 ? view.getUint32(place, true) : view.getUint16(place, true);
    });
  };
  return head.meshes.flatMap(({ name = '', primitives }) => primitives.map(({ attributes, indices }) => ({ name, points: rows(attributes.POSITION, 3), index: rows(indices, 1) })));
}

const between = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function dotted(corners: readonly [Spot, Spot, Spot], put: (dot: Spot) => void): void {
  const [p, q, r] = corners, sides = [between(p, q), between(q, r), between(r, p)], long = Math.max(...sides), first = sides.indexOf(long), a = corners[first] ?? p, b = corners[(first + 1) % 3] ?? q, c = corners[(first + 2) % 3] ?? r;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const, area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  const rows = Math.max(1, Math.ceil(area / Math.max(long, 1e-9) / LOOSE.step)), wide = Math.max(1, Math.ceil(long / LOOSE.step));
  for (let row = 0; row <= rows; row++) {
    const up = row / rows, steps = Math.max(1, Math.ceil(wide * (1 - up)));
    for (let i = 0; i <= steps; i++) {
      const along = i / steps * (1 - up);
      put([a[0] + u[0] * along + v[0] * up, a[1] + u[1] * along + v[1] * up, a[2] + u[2] * along + v[2] * up]);
    }
  }
}

function piecesOf({ name, points, index }: Surface): { readonly name: string; readonly triangles: readonly (readonly [Spot, Spot, Spot])[] }[] {
  const ids = new Map<string, number>(), spot = (at: number): Spot => [points[at * 3] ?? 0, points[at * 3 + 1] ?? 0, points[at * 3 + 2] ?? 0], idOf = Array.from({ length: points.length / 3 }, (_, at) => {
    const key = spot(at).map((value) => Math.round(value / LOOSE.weld)).join(), known = ids.get(key) ?? ids.size;
    ids.set(key, known);
    return known;
  });
  const root = Array.from({ length: ids.size }, (_, i) => i), top = (from: number): number => {
    let at = from;
    while (root[at] !== at) at = root[at] = root[root[at] ?? at] ?? at;
    return at;
  };
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) root[top(idOf[index[t + k] ?? 0] ?? 0)] = top(idOf[index[t] ?? 0] ?? 0);
  const groups = new Map<number, (readonly [Spot, Spot, Spot])[]>();
  for (let t = 0; t < index.length; t += 3) {
    const at = top(idOf[index[t] ?? 0] ?? 0), group = groups.get(at) ?? [];
    group.push([spot(index[t] ?? 0), spot(index[t + 1] ?? 0), spot(index[t + 2] ?? 0)]);
    groups.set(at, group);
  }
  return [...groups.values()].map((triangles) => ({ name, triangles }));
}

export function looseParts(surfaces: readonly Surface[]): LoosePart[] {
  const pieces = surfaces.filter(({ name }) => name !== LOOSE.skipped).flatMap(piecesOf), grid = new Map<string, Map<number, Spot[]>>(), cellOf = (dot: Spot): Spot => [Math.floor(dot[0] / LOOSE.cell), Math.floor(dot[1] / LOOSE.cell), Math.floor(dot[2] / LOOSE.cell)];
  const dots = pieces.map(({ triangles }, own) => {
    const list: Spot[] = [];
    for (const corners of triangles) dotted(corners, (dot) => {
      const key = cellOf(dot).join(), cell = grid.get(key) ?? new Map<number, Spot[]>(), held = cell.get(own) ?? [];
      list.push(dot);
      held.push(dot);
      cell.set(own, held);
      grid.set(key, cell);
    });
    return list;
  });
  const group = pieces.map((_, own) => own), least = pieces.map(() => Number.POSITIVE_INFINITY), top = (from: number): number => {
    let at = from;
    while (group[at] !== at) at = group[at] = group[group[at] ?? at] ?? at;
    return at;
  };
  const near = (own: number, meet: (other: number, gap: number) => void): void => {
    for (const dot of dots[own] ?? []) {
      const [x, y, z] = cellOf(dot);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const [other, held] of grid.get(`${x + i},${y + j},${z + k}`) ?? []) {
        if (top(other) !== top(own)) meet(other, held.reduce((best, spot) => Math.min(best, between(spot, dot)), Number.POSITIVE_INFINITY));
      }
    }
  };
  for (const own of pieces.keys()) near(own, (other, gap) => { if (gap < LOOSE.gap) group[top(own)] = top(other); });
  for (const own of pieces.keys()) near(own, (_, gap) => { least[top(own)] = Math.min(least[top(own)] ?? gap, gap); });
  const groups = new Map<number, number[]>();
  for (const own of pieces.keys()) groups.set(top(own), [...groups.get(top(own)) ?? [], own]);
  const surface = (own: readonly number[]): number => own.reduce((sum, at) => sum + (dots[at]?.length ?? 0), 0), [, ...loose] = [...groups].sort(([, a], [, b]) => surface(b) - surface(a));
  return loose.map(([at, own]) => {
    const corners = own.flatMap((piece) => pieces[piece]?.triangles.flat() ?? []), edge = (pick: (...values: number[]) => number): Spot => [0, 1, 2].map((k) => corners.reduce((best, corner) => pick(best, corner[k] ?? 0), corners[0]?.[k] ?? 0)) as [number, number, number];
    return { name: pieces[at]?.name ?? '', triangles: corners.length / 3, low: edge(Math.min), high: edge(Math.max), gap: least[at] ?? Number.POSITIVE_INFINITY };
  });
}

if (process.argv[1] && basename(process.argv[1]) === 'street-loose.ts') for (const path of process.argv.slice(2)) {
  const found = looseParts(surfacesOf(readFileSync(path)));
  console.log(basename(path), found.length === 0 ? 'nothing hangs free' : `${found.length} parts hang free`);
  for (const { name, triangles, low, high, gap } of found) console.log('  ', name, triangles, 'triangles from', low.map((value) => value.toFixed(3)).join(' '), 'to', high.map((value) => value.toFixed(3)).join(' '), 'gap', Number.isFinite(gap) ? `${(gap * 1000).toFixed(1)} mm` : `over ${LOOSE.cell * 1000} mm`);
}
