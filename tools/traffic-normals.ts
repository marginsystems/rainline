import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { closeModel, GL, GLB, openModel, type Model, type ModelHead } from './parcels.ts';

export const MEND = {
  crease: 38,
  weld: 2e-4,
  apart: 400,
  parts: ['Body', 'Paint', 'Trim', 'Lamps', 'Glass'],
} as const;

const WIDE: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

type Rows = Float32Array | Uint8Array | Uint16Array | Uint32Array;

export interface Skin {
  readonly points: ArrayLike<number>;
  readonly normals: ArrayLike<number>;
  readonly index: ArrayLike<number>;
}

export interface Mended {
  readonly from: readonly number[];
  readonly normals: Float32Array;
  readonly index: Uint32Array;
}

export function mended({ points, normals, index }: Skin, crease: number): Mended {
  const spots = new Map<string, number>(), spotOf = Int32Array.from({ length: points.length / 3 }, (_, i) => {
    const key = [0, 1, 2].map((k) => Math.round((points[i * 3 + k] ?? 0) / MEND.weld)).join(), known = spots.get(key) ?? spots.size;
    spots.set(key, known);
    return known;
  });
  const faces = index.length / 3, way = new Float64Array(faces * 3), corners = new Float64Array(faces * 3), around: number[][] = Array.from({ length: spots.size }, () => []);
  const point = (at: number): readonly [number, number, number] => [points[at * 3] ?? 0, points[at * 3 + 1] ?? 0, points[at * 3 + 2] ?? 0];
  for (let f = 0; f < faces; f++) {
    const at = [0, 1, 2].map((k) => index[f * 3 + k] ?? 0), [a, b, c] = at.map(point) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const, n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const, area = Math.hypot(...n);
    const facing = at.reduce((sum, i) => sum + n[0] * (normals[i * 3] ?? 0) + n[1] * (normals[i * 3 + 1] ?? 0) + n[2] * (normals[i * 3 + 2] ?? 0), 0) < 0 ? -1 : 1;
    for (let k = 0; k < 3; k++) way[f * 3 + k] = area > 0 ? (n[k] ?? 0) / area * facing : 0;
    [a, b, c].forEach((own, k, all) => {
      const one = all[(k + 1) % 3] ?? own, two = all[(k + 2) % 3] ?? own, p = [one[0] - own[0], one[1] - own[1], one[2] - own[2]] as const, q = [two[0] - own[0], two[1] - own[1], two[2] - own[2]] as const;
      const long = Math.hypot(...p) * Math.hypot(...q), angle = long > 0 ? Math.acos(Math.max(-1, Math.min(1, (p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / long))) : 0;
      corners[f * 3 + k] = area * angle;
      if (area > 0) around[spotOf[at[k] ?? 0] ?? 0]?.push(f * 3 + k);
    });
  }
  const least = Math.cos(crease * Math.PI / 180), made = new Float64Array(faces * 9);
  for (const fan of around) {
    const root = fan.map((_, i) => i), top = (i: number): number => { let at = i; while (root[at] !== at) at = root[at] ?? at; return at; };
    const beside = fan.map((corner) => {
      const f = Math.floor(corner / 3), k = corner % 3;
      return [spotOf[index[f * 3 + (k + 1) % 3] ?? 0] ?? -1, spotOf[index[f * 3 + (k + 2) % 3] ?? 0] ?? -1] as const;
    });
    for (let i = 0; i < fan.length; i++) for (let j = i + 1; j < fan.length; j++) {
      const [a, b] = beside[i] ?? [-1, -1], [c, d] = beside[j] ?? [-2, -2];
      if (a !== c && a !== d && b !== c && b !== d) continue;
      const f = Math.floor((fan[i] ?? 0) / 3) * 3, g = Math.floor((fan[j] ?? 0) / 3) * 3, turn = (way[f] ?? 0) * (way[g] ?? 0) + (way[f + 1] ?? 0) * (way[g + 1] ?? 0) + (way[f + 2] ?? 0) * (way[g + 2] ?? 0);
      if (turn > least) root[top(i)] = top(j);
    }
    const sums = new Map<number, [number, number, number]>();
    fan.forEach((corner, i) => {
      const sum = sums.get(top(i)) ?? [0, 0, 0], f = Math.floor(corner / 3) * 3, weight = corners[corner] ?? 0;
      for (let k = 0; k < 3; k++) sum[k] = (sum[k] ?? 0) + (way[f + k] ?? 0) * weight;
      sums.set(top(i), sum);
    });
    fan.forEach((corner, i) => {
      const sum = sums.get(top(i)) ?? [0, 1, 0], long = Math.hypot(...sum) || 1;
      sum.forEach((value, k) => { made[corner * 3 + k] = value / long; });
    });
  }
  const rows = new Map<string, number>(), from: number[] = [], out: number[] = [], order: number[] = [];
  for (let corner = 0; corner < faces * 3; corner++) {
    const at = index[corner] ?? 0, n = [0, 1, 2].map((k) => made[corner * 3 + k] ?? 0);
    if (!n.some((value) => value !== 0)) for (let k = 0; k < 3; k++) n[k] = normals[at * 3 + k] ?? 0;
    const key = `${at},${n.map((value) => Math.round(value * MEND.apart)).join()}`, known = rows.get(key);
    if (known === undefined) {
      rows.set(key, from.length);
      order.push(from.length);
      from.push(at);
      out.push(...n);
    } else order.push(known);
  }
  return { from, normals: Float32Array.from(out), index: Uint32Array.from(order) };
}

function rowsOf({ head, body }: Model, at: number): { readonly rows: Rows; readonly wide: number } {
  const accessor = head.accessors[at], view = head.bufferViews[accessor?.bufferView ?? -1];
  if (!accessor || !view) throw new Error(`The model has no accessor ${at}`);
  const View = accessor.componentType === GL.float ? Float32Array : accessor.componentType === GL.long ? Uint32Array : accessor.componentType === GL.short ? Uint16Array : Uint8Array, wide = WIDE[accessor.type] ?? 1, tight = wide * View.BYTES_PER_ELEMENT;
  const step = view.byteStride ?? tight, from = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0), bytes = new Uint8Array(accessor.count * tight);
  for (let row = 0; row < accessor.count; row++) bytes.set(body.subarray(from + row * step, from + row * step + tight), row * tight);
  return { rows: new View(bytes.buffer), wide };
}

export function blankLike(rows: Rows, size: number): Rows {
  if (rows instanceof Float32Array) return new Float32Array(size);
  if (rows instanceof Uint32Array) return new Uint32Array(size);
  return rows instanceof Uint16Array ? new Uint16Array(size) : new Uint8Array(size);
}

export function mendModel(file: Uint8Array): Uint8Array {
  const model = openModel(file), { head } = model, chunks: Uint8Array[] = [], views: object[] = [], accessors: object[] = [], names = (head.materials ?? []) as readonly { readonly name?: string }[], used = JSON.stringify(head.materials ?? []);
  let at = 0;
  const place = (bytes: Uint8Array, target?: number): number => {
    const pad = (GLB.align - bytes.length % GLB.align) % GLB.align;
    views.push({ buffer: 0, byteOffset: at, byteLength: bytes.length, ...(target === undefined ? {} : { target }) });
    chunks.push(bytes, new Uint8Array(pad));
    at += bytes.length + pad;
    return views.length - 1;
  };
  const store = (rows: Rows, like: object, count: number, target: number, extra: object = {}): number => accessors.push({ ...like, bufferView: place(new Uint8Array(rows.buffer, rows.byteOffset, rows.byteLength), target), byteOffset: 0, count, ...extra }) - 1;
  const meshes = head.meshes.map((mesh) => ({ ...mesh, primitives: mesh.primitives.map((primitive) => {
    const { attributes, indices } = primitive, name = names[(primitive as { readonly material?: number }).material ?? -1]?.name ?? '', { POSITION: place3, NORMAL: way } = attributes;
    if (place3 === undefined || way === undefined || indices === undefined) throw new Error(`${name} has no surface`);
    const points = rowsOf(model, place3).rows, index = rowsOf(model, indices).rows, normals = rowsOf(model, way).rows, fixed = (MEND.parts as readonly string[]).includes(name) ? mended({ points, normals, index }, MEND.crease) : { from: Array.from({ length: points.length / 3 }, (_, i) => i), normals: normals as Float32Array, index: Uint32Array.from(index) };
    const kept = Object.entries(attributes).filter(([key]) => !/^TEXCOORD_[1-9]$/.test(key) || used.includes(`"texCoord":${key.slice(-1)}`)), count = fixed.from.length;
    const next = Object.fromEntries(kept.map(([key, old]) => {
      const { rows, wide } = rowsOf(model, old), out = key === 'NORMAL' ? fixed.normals : blankLike(rows, count * wide);
      if (key !== 'NORMAL') fixed.from.forEach((row, to) => { for (let k = 0; k < wide; k++) out[to * wide + k] = rows[row * wide + k] ?? 0; });
      return [key, store(out, head.accessors[old] ?? {}, count, GL.rows)];
    }));
    const small = count < GL.shortMost;
    return { ...primitive, attributes: next, indices: store(small ? Uint16Array.from(fixed.index) : fixed.index, { componentType: small ? GL.short : GL.long, type: 'SCALAR' }, fixed.index.length, GL.corners) };
  }) }));
  const images = head.images?.map((image) => {
    const view = head.bufferViews[image.bufferView];
    if (!view) throw new Error('A picture is missing');
    return { ...image, bufferView: place(model.body.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)) };
  }), body = new Uint8Array(at);
  let to = 0;
  for (const chunk of chunks) {
    body.set(chunk, to);
    to += chunk.length;
  }
  return closeModel({ head: { ...head, meshes, accessors, bufferViews: views, buffers: [{ byteLength: at }], ...(images ? { images } : {}) } as ModelHead, body });
}

if (process.argv[1] && basename(process.argv[1]) === 'traffic-normals.ts') for (const path of process.argv.slice(2)) {
  const before = readFileSync(path), after = mendModel(before);
  writeFileSync(path, after);
  console.log(basename(path), `${Math.round(before.length / 1024)} KB to ${Math.round(after.length / 1024)} KB`);
}
