import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import { GL, GLB } from './parcels.ts';
import { shadingOf, truer, unfolded } from './street-normals.ts';

export const STREET = {
  near: { Body: 14000, Trim: 18900, Glass: 1300 },
  far: { Far: 4600 },
  error: { Body: 0.003, Trim: 0.0014, Glass: 0.0014, far: 0.012, share: 0.008, least: 0.0005 },
  search: { low: 3, high: 3000, rounds: 9, close: 0.02 },
  weights: { normal: 1, tint: 0.6, look: 0.5, uv: 0.7 },
  same: { points: 2e5, normals: 200, uv: 2000, tint: 500 },
  paint: 10,
  glass: 11,
  casts: { all: 1, onPaint: 200 },
  sky: { rays: 72, turn: 2.399963 },
  road: { dark: 0.55, fades: 0.35 },
  upright: 0.9,
  reach: 1.6,
  lift: 0.0025,
  ground: 0.02,
  leaf: 4,
  speck: { size: 0.008, triangles: 2 },
} as const;

const ROW = { tint: 3, look: 7, uv: 9, wide: 11 } as const, RAY = { flat: 1e-12, edge: 1e-14, self: 1e-5 } as const, FULL = { byte: 255, short: 65535 } as const, HEAD = GLB.header + GLB.chunk;

export interface Piece {
  readonly name: string;
  readonly points: Float32Array;
  readonly normals: Float32Array;
  readonly uv: Float32Array;
  readonly tint: Float32Array;
  readonly look: Uint8Array;
  readonly index: Uint32Array;
}

interface Head {
  readonly meshes: readonly { readonly name: string; readonly primitives: readonly { readonly attributes: Readonly<Record<string, number>>; readonly indices: number }[] }[];
  readonly accessors: readonly { readonly bufferView: number; readonly count: number }[];
  readonly bufferViews: readonly { readonly byteOffset: number; readonly byteLength: number }[];
}

export function readPieces(file: Uint8Array): readonly Piece[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength), size = view.getUint32(GLB.header, true), head = JSON.parse(new TextDecoder().decode(file.subarray(HEAD, HEAD + size))) as Head, start = HEAD + GLB.chunk + size;
  const bytes = (at: number | undefined): Uint8Array<ArrayBuffer> => {
    const held = head.bufferViews[head.accessors[at ?? -1]?.bufferView ?? -1];
    if (!held) throw new Error('A street car is missing an attribute');
    return new Uint8Array(file.subarray(start + held.byteOffset, start + held.byteOffset + held.byteLength));
  };
  return head.meshes.map(({ name, primitives: [first] }) => {
    if (!first) throw new Error(`${name} is empty`);
    const { attributes: a, indices } = first, floats = (at: number | undefined): Float32Array => new Float32Array(bytes(at).buffer);
    return { name, points: floats(a.POSITION), normals: floats(a.NORMAL), uv: floats(a.TEXCOORD_0), tint: floats(a.COLOR_0), look: bytes(a._LOOK), index: new Uint32Array(bytes(indices).buffer) };
  });
}

export function welded(piece: Piece): Piece {
  const { same } = STREET, count = piece.points.length / 3, seen = new Map<string, number>(), to = new Uint32Array(count), kept: number[] = [];
  for (let i = 0; i < count; i++) {
    const row: number[] = [];
    for (let k = 0; k < 3; k++) row.push(Math.round((piece.points[i * 3 + k] ?? 0) * same.points), Math.round((piece.normals[i * 3 + k] ?? 0) * same.normals));
    for (let k = 0; k < 2; k++) row.push(Math.round((piece.uv[i * 2 + k] ?? 0) * same.uv));
    for (let k = 0; k < 4; k++) row.push(Math.round((piece.tint[i * 4 + k] ?? 0) * same.tint), piece.look[i * 4 + k] ?? 0);
    const key = row.join(), known = seen.get(key);
    if (known === undefined) {
      seen.set(key, kept.length);
      to[i] = kept.length;
      kept.push(i);
    } else to[i] = known;
  }
  const index: number[] = [];
  for (let t = 0; t < piece.index.length; t += 3) {
    const [a = 0, b = 0, c = 0] = [0, 1, 2].map((k) => to[piece.index[t + k] ?? 0]);
    if (a !== b && b !== c && a !== c) index.push(a, b, c);
  }
  return picked(piece, kept, Uint32Array.from(index));
}

function picked(piece: Piece, kept: readonly number[], index: Uint32Array): Piece {
  const take = <T extends Float32Array | Uint8Array>(rows: T, wide: number, out: T): T => {
    kept.forEach((from, at) => {
      for (let k = 0; k < wide; k++) out[at * wide + k] = rows[from * wide + k] ?? 0;
    });
    return out;
  };
  const n = kept.length;
  return { name: piece.name, points: take(piece.points, 3, new Float32Array(n * 3)), normals: take(piece.normals, 3, new Float32Array(n * 3)), uv: take(piece.uv, 2, new Float32Array(n * 2)), tint: take(piece.tint, 4, new Float32Array(n * 4)), look: take(piece.look, 4, new Uint8Array(n * 4)), index };
}

export function islands(index: Uint32Array, count: number): readonly Uint32Array[] {
  const root = Uint32Array.from({ length: count }, (_, i) => i);
  const top = (at: number): number => {
    let i = at;
    while ((root[i] ?? i) !== i) {
      root[i] = root[root[i] ?? i] ?? i;
      i = root[i] ?? i;
    }
    return i;
  };
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) root[top(index[t + k] ?? 0)] = top(index[t] ?? 0);
  const groups = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    const at = top(index[t] ?? 0), group = groups.get(at) ?? [];
    group.push(index[t] ?? 0, index[t + 1] ?? 0, index[t + 2] ?? 0);
    groups.set(at, group);
  }
  return [...groups.values()].map((group) => Uint32Array.from(group));
}

export function withoutSpecks(piece: Piece): Piece {
  const kept = islands(piece.index, piece.points.length / 3).filter((part) => {
    const size = Math.hypot(...[0, 1, 2].map((k) => {
      const along = [...part].map((at) => piece.points[at * 3 + k] ?? 0);
      return Math.max(...along) - Math.min(...along);
    }));
    return part.length / 3 > STREET.speck.triangles || size > STREET.speck.size;
  });
  return { ...piece, index: Uint32Array.from(kept.flatMap((part) => [...part])) };
}

export function lighter(piece: Piece, triangles: number, error: number): Piece {
  const count = piece.points.length / 3, { wide } = ROW, rows = new Float32Array(count * wide), { normal, tint, look, uv } = STREET.weights, { share, least } = STREET.error, { low, high, rounds, close } = STREET.search;
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) rows[i * wide + k] = piece.normals[i * 3 + k] ?? 0;
    for (let k = 0; k < 4; k++) rows[i * wide + ROW.tint + k] = Math.sqrt(piece.tint[i * 4 + k] ?? 0);
    for (let k = 0; k < 2; k++) rows[i * wide + ROW.look + k] = (piece.look[i * 4 + k] ?? 0) / FULL.byte;
    for (let k = 0; k < 2; k++) rows[i * wide + ROW.uv + k] = piece.uv[i * 2 + k] ?? 0;
  }
  const parts = islands(piece.index, count).map((index) => {
    const from = [Infinity, Infinity, Infinity], to = [-Infinity, -Infinity, -Infinity];
    for (const at of index) for (let k = 0; k < 3; k++) {
      const value = piece.points[at * 3 + k] ?? 0;
      from[k] = Math.min(from[k] ?? value, value);
      to[k] = Math.max(to[k] ?? value, value);
    }
    const care = piece.name === 'Trim' ? piece.tint[(index[0] ?? 0) * 4 + 3] ?? 1 : 1, size = Math.hypot(...to.map((value, k) => value - (from[k] ?? value)));
    return { index, most: Math.max(least, Math.min(error * Math.max(1, care), size * share * care)) };
  });
  const thin = (strict: number): readonly Uint32Array[] => parts.map(({ index, most }) => {
    const k = strict * most, weights = [normal * k, normal * k, normal * k, tint * k, tint * k, tint * k, tint * k, look * k, look * k, uv * k, uv * k];
    return MeshoptSimplifier.simplifyWithAttributes(index, piece.points, 3, rows, wide, weights, null, 0, most, ['ErrorAbsolute', 'Sparse'])[0];
  });
  let from: number = low, to: number = high, best = thin(low);
  for (let round = 0; round < rounds; round++) {
    const strict = Math.sqrt(from * to), made = thin(strict), total = made.reduce((sum, { length }) => sum + length / 3, 0);
    if (total > triangles) to = strict;
    else {
      from = strict;
      best = made;
      if (total > triangles * (1 - close)) break;
    }
  }
  const index = Uint32Array.from(best.flatMap((part) => [...part])), used = [...new Set(index)].sort((a, b) => a - b), at = new Map(used.map((old, i) => [old, i]));
  return picked(piece, used, index.map((old) => at.get(old) ?? 0));
}

interface Node {
  readonly low: readonly [number, number, number];
  readonly high: readonly [number, number, number];
  readonly children?: readonly [Node, Node];
  readonly triangles?: Float64Array;
}

function tree(rows: Float64Array, order: Uint32Array): Node {
  const low: [number, number, number] = [Infinity, Infinity, Infinity], high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const t of order) for (let k = 0; k < 9; k++) {
    const axis = k % 3, value = rows[t * 9 + k] ?? 0;
    low[axis] = Math.min(low[axis] ?? value, value);
    high[axis] = Math.max(high[axis] ?? value, value);
  }
  if (order.length <= STREET.leaf) {
    const triangles = new Float64Array(order.length * 9);
    order.forEach((t, i) => triangles.set(rows.subarray(t * 9, t * 9 + 9), i * 9));
    return { low, high, triangles };
  }
  const long = [0, 1, 2].reduce((best, k) => ((high[k] ?? 0) - (low[k] ?? 0) > (high[best] ?? 0) - (low[best] ?? 0) ? k : best), 0);
  const middle = (t: number): number => (rows[t * 9 + long] ?? 0) + (rows[t * 9 + 3 + long] ?? 0) + (rows[t * 9 + 6 + long] ?? 0);
  const sorted = Uint32Array.from(order).sort((a, b) => middle(a) - middle(b)), half = sorted.length >> 1;
  return { low, high, children: [tree(rows, sorted.slice(0, half)), tree(rows, sorted.slice(half))] };
}

type Ray = readonly [ox: number, oy: number, oz: number, dx: number, dy: number, dz: number];

function blocked(node: Node, ray: Ray, reach: number): boolean {
  let from = 0, to = reach;
  for (let k = 0; k < 3; k++) {
    const o = ray[k] ?? 0, d = 1 / ((ray[k + 3] ?? 0) || RAY.flat), a = ((node.low[k] ?? 0) - o) * d, b = ((node.high[k] ?? 0) - o) * d;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
    if (from > to) return false;
  }
  if (node.children) return blocked(node.children[0], ray, reach) || blocked(node.children[1], ray, reach);
  const [ox, oy, oz, dx, dy, dz] = ray, t = node.triangles ?? new Float64Array();
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i] ?? 0, ay = t[i + 1] ?? 0, az = t[i + 2] ?? 0, ux = (t[i + 3] ?? 0) - ax, uy = (t[i + 4] ?? 0) - ay, uz = (t[i + 5] ?? 0) - az, vx = (t[i + 6] ?? 0) - ax, vy = (t[i + 7] ?? 0) - ay, vz = (t[i + 8] ?? 0) - az;
    const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz;
    if (Math.abs(det) < RAY.edge) continue;
    const sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const far = (vx * qx + vy * qy + vz * qz) / det;
    if (far > RAY.self && far < reach) return true;
  }
  return false;
}

const SKY = Array.from({ length: STREET.sky.rays }, (_, i) => {
  const rise = Math.sqrt((i + 0.5) / STREET.sky.rays), turn = i * STREET.sky.turn, flat = Math.sqrt(1 - rise * rise);
  return [Math.cos(turn) * flat, Math.sin(turn) * flat, rise] as const;
});

export function shaded(pieces: readonly Piece[], solid: readonly Piece[]): void {
  const treeOf = (least: number): Node => {
    const rows: number[] = [];
    for (const { points, index, look } of solid) for (let t = 0; t < index.length; t += 3) {
      if ((look[(index[t] ?? 0) * 4 + 2] ?? 0) < least) continue;
      for (const at of index.subarray(t, t + 3)) rows.push(points[at * 3] ?? 0, points[at * 3 + 1] ?? 0, points[at * 3 + 2] ?? 0);
    }
    const wall = Float64Array.from(rows);
    return tree(wall, Uint32Array.from({ length: wall.length / 9 }, (_, i) => i));
  };
  const all = treeOf(STREET.casts.all), large = treeOf(STREET.casts.onPaint);
  for (const { name, points, normals, look } of pieces) for (let i = 0; i < points.length / 3; i++) {
    const root = name === 'Body' || look[i * 4 + 3] === STREET.paint ? large : all;
    if (name === 'Glass') {
      look[i * 4 + 2] = FULL.byte;
      continue;
    }
    const x = points[i * 3] ?? 0, y = points[i * 3 + 1] ?? 0, z = points[i * 3 + 2] ?? 0, nx = normals[i * 3] ?? 0, ny = normals[i * 3 + 1] ?? 0, nz = normals[i * 3 + 2] ?? 0;
    const flip = Math.abs(ny) < STREET.upright, tx = flip ? nz : 0, ty = flip ? 0 : -nz, tz = flip ? -nx : ny, long = Math.hypot(tx, ty, tz) || 1, ax = tx / long, ay = ty / long, az = tz / long, bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax;
    let open = 0;
    for (const [u, v, w] of SKY) {
      const dx = ax * u + bx * v + nx * w, dy = ay * u + by * v + ny * w, dz = az * u + bz * v + nz * w;
      const ray: Ray = [x + nx * STREET.lift, y + ny * STREET.lift, z + nz * STREET.lift, dx, dy, dz];
      if (!blocked(root, ray, STREET.reach)) open += dy < 0 ? 1 - STREET.road.dark * Math.exp(-Math.max(0, y) / STREET.road.fades) * -dy : 1;
    }
    look[i * 4 + 2] = Math.round(FULL.byte * open / SKY.length);
  }
}

export function writePieces(pieces: readonly Piece[]): Uint8Array {
  const chunks: Uint8Array[] = [], bufferViews: object[] = [], accessors: object[] = [];
  let at = 0;
  const store = (rows: Float32Array | Uint8Array | Uint16Array | Uint32Array, type: string, componentType: number, count: number, extra: object = {}, target: number = GL.rows): number => {
    const bytes = new Uint8Array(rows.buffer, rows.byteOffset, rows.byteLength), pad = (GLB.align - (bytes.length % GLB.align)) % GLB.align;
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length, target });
    accessors.push({ bufferView: bufferViews.length - 1, componentType, count, type, ...extra });
    chunks.push(bytes, new Uint8Array(pad));
    at += bytes.length + pad;
    return accessors.length - 1;
  };
  const meshes = pieces.map(({ name, points, normals, uv, tint, look, index }, material) => {
    const count = points.length / 3, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    points.forEach((value, i) => {
      low[i % 3] = Math.min(low[i % 3] ?? value, value);
      high[i % 3] = Math.max(high[i % 3] ?? value, value);
    });
    const plain = name === 'Body';
    const attributes = {
      POSITION: store(points, 'VEC3', GL.float, count, { min: low, max: high }), NORMAL: store(normals, 'VEC3', GL.float, count),
      ...(plain ? {} : { TEXCOORD_0: store(uv, 'VEC2', GL.float, count), COLOR_0: store(Uint16Array.from(tint, (value) => Math.round(Math.min(1, Math.max(0, value)) * FULL.short)), 'VEC4', GL.short, count, { normalized: true }) }),
      _LOOK: store(look, 'VEC4', GL.byte, count, { normalized: true }),
    };
    return { name, primitives: [{ attributes, indices: count < GL.shortMost ? store(Uint16Array.from(index), 'SCALAR', GL.short, index.length, {}, GL.corners) : store(index, 'SCALAR', GL.long, index.length, {}, GL.corners), material }] };
  });
  const head = { asset: { version: '2.0', generator: 'tools/street-cars.ts' }, scene: 0, scenes: [{ nodes: pieces.map((_, i) => i) }], nodes: pieces.map(({ name }, mesh) => ({ name, mesh })), meshes, materials: pieces.map(({ name }) => ({ name })), accessors, bufferViews, buffers: [{ byteLength: at }] };
  const text = Buffer.from(JSON.stringify(head)), words = Math.ceil(text.length / GLB.align) * GLB.align, out = Buffer.alloc(HEAD + GLB.chunk + words + at);
  [GLB.mark, GLB.version, out.length, words, GLB.json].forEach((value, i) => out.writeUInt32LE(value, i * 4));
  out.fill(' ', HEAD, HEAD + words);
  out.set(text, HEAD);
  out.writeUInt32LE(at, HEAD + words);
  out.writeUInt32LE(GLB.body, HEAD + words + GLB.align);
  let to = HEAD + GLB.chunk + words;
  for (const chunk of chunks) {
    out.set(chunk, to);
    to += chunk.length;
  }
  return out;
}

export function blended(pieces: readonly Piece[], name: string): Piece {
  const rows = { points: [] as number[], normals: [] as number[], uv: [] as number[], tint: [] as number[], look: [] as number[], index: [] as number[] };
  for (const piece of pieces) {
    const base = rows.points.length / 3, kind = piece.name === 'Body' ? STREET.paint : piece.name === 'Glass' ? STREET.glass : null;
    for (const at of piece.index) rows.index.push(at + base);
    for (const value of piece.points) rows.points.push(value);
    for (const value of piece.normals) rows.normals.push(value);
    for (const value of piece.uv) rows.uv.push(value);
    piece.tint.forEach((value, i) => rows.tint.push(i % 4 === 3 ? 1 : value));
    piece.look.forEach((value, i) => rows.look.push(i % 4 === 3 && kind !== null ? kind : value));
  }
  return { name, points: Float32Array.from(rows.points), normals: Float32Array.from(rows.normals), uv: Float32Array.from(rows.uv), tint: Float32Array.from(rows.tint), look: Uint8Array.from(rows.look), index: Uint32Array.from(rows.index) };
}

export function streetCar(near: Uint8Array, far: Uint8Array): readonly Piece[] {
  const parts = readPieces(near).map((piece) => {
    const whole = welded(piece), name = piece.name as keyof typeof STREET.near, thin = unfolded(lighter(whole, STREET.near[name], STREET.error[name]));
    return name === 'Trim' ? withoutSpecks(thin) : truer(thin, shadingOf(whole));
  });
  const plain = lighter(welded(blended(readPieces(far), 'Far')), STREET.far.Far, STREET.error.far), opaque = parts.filter(({ name }) => name !== 'Glass');
  shaded(parts, opaque);
  shaded([plain], [plain]);
  return [...parts, plain];
}

if (process.argv[1] && basename(process.argv[1]) === 'street-cars.ts') {
  const [, , from = '', to = '', ...names] = process.argv;
  await MeshoptSimplifier.ready;
  mkdirSync(to, { recursive: true });
  for (const name of names) {
    const pieces = streetCar(readFileSync(join(from, `${name}-near.glb`)), readFileSync(join(from, `${name}-far.glb`))), file = writePieces(pieces);
    writeFileSync(join(to, `${name}.glb`), file);
    console.log(name, `${Math.round(file.length / 1024)} KB`, ...pieces.map((piece) => `${piece.name} ${piece.index.length / 3} triangles ${piece.points.length / 3} points`));
  }
}
