import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import type { KitNote, KitPiece } from '../../src/world/mirage/kit.ts';
import { writePack, type PartSource } from './pack.ts';

interface Squeezed {
  readonly byteOffset?: number;
  readonly byteLength: number;
  readonly byteStride: number;
  readonly count: number;
  readonly mode: string;
}

interface GlbHead {
  readonly nodes: readonly { readonly name: string; readonly children?: readonly number[]; readonly mesh?: number; readonly translation?: readonly number[]; readonly rotation?: readonly number[]; readonly scale?: readonly number[] }[];
  readonly meshes: readonly { readonly primitives: readonly { readonly attributes: Readonly<Record<string, number>>; readonly indices: number; readonly material?: number }[] }[];
  readonly materials?: readonly { readonly name: string }[];
  readonly accessors: readonly { readonly bufferView: number; readonly byteOffset?: number; readonly componentType: number; readonly count: number; readonly type: string }[];
  readonly bufferViews: readonly { readonly byteOffset?: number; readonly byteStride?: number; readonly extensions?: { readonly EXT_meshopt_compression?: Squeezed } }[];
  readonly buffers?: readonly { readonly uri?: string; readonly byteLength?: number }[];
}

const WIDE: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const READ: Readonly<Record<number, { readonly bytes: number; readonly full: number; read(view: DataView, at: number): number }>> = {
  5120: { bytes: 1, full: 127, read: (view, at) => view.getInt8(at) },
  5121: { bytes: 1, full: 255, read: (view, at) => view.getUint8(at) },
  5122: { bytes: 2, full: 32767, read: (view, at) => view.getInt16(at, true) },
  5123: { bytes: 2, full: 65535, read: (view, at) => view.getUint16(at, true) },
  5125: { bytes: 4, full: 1, read: (view, at) => view.getUint32(at, true) },
  5126: { bytes: 4, full: 1, read: (view, at) => view.getFloat32(at, true) },
};

export interface GlbPart {
  readonly name: string;
  readonly material: string;
  readonly index: Uint32Array;
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  readonly colour: Float32Array | null;
}

function openModel(path: string): { readonly head: GlbHead; readonly body: DataView } {
  const file = readFileSync(path);
  if (path.endsWith('.gltf')) {
    const head = JSON.parse(file.toString('utf8')) as GlbHead, bytes = readFileSync(join(dirname(path), head.buffers?.[0]?.uri ?? ''));
    return { head, body: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
  }
  const length = file.readUInt32LE(12), head = JSON.parse(file.toString('utf8', 20, 20 + length)) as GlbHead, start = file.byteOffset + 28 + length;
  if (!head.bufferViews.some(({ extensions }) => extensions?.EXT_meshopt_compression)) return { head, body: new DataView(file.buffer, start) };
  const loose = new Uint8Array(head.buffers?.[1]?.byteLength ?? 0);
  for (const { byteOffset = 0, extensions } of head.bufferViews) {
    const packed = extensions?.EXT_meshopt_compression;
    if (packed) MeshoptDecoder.decodeGltfBuffer(loose.subarray(byteOffset, byteOffset + packed.count * packed.byteStride), packed.count, packed.byteStride, new Uint8Array(file.buffer, start + (packed.byteOffset ?? 0), packed.byteLength), packed.mode);
  }
  return { head, body: new DataView(loose.buffer) };
}

function placedAt(values: Float32Array, node: GlbHead['nodes'][number], direction: boolean): Float32Array {
  const [qx = 0, qy = 0, qz = 0, qw = 1] = node.rotation ?? [], [sx = 1, sy = 1, sz = 1] = direction ? [] : node.scale ?? [], [tx = 0, ty = 0, tz = 0] = direction ? [] : node.translation ?? [], out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i += 3) {
    const x = (values[i] ?? 0) * sx, y = (values[i + 1] ?? 0) * sy, z = (values[i + 2] ?? 0) * sz, ux = 2 * (qy * z - qz * y), uy = 2 * (qz * x - qx * z), uz = 2 * (qx * y - qy * x);
    out.set([x + qw * ux + qy * uz - qz * uy + tx, y + qw * uy + qz * ux - qx * uz + ty, z + qw * uz + qx * uy - qy * ux + tz], i);
  }
  return out;
}

export interface GlbSolid {
  readonly name: string;
  readonly material: string;
  readonly index: Uint32Array;
  readonly position: Float32Array;
}

type Opened = ReturnType<typeof openModel>;

const puller = ({ head, body }: Opened, path: string) => (index: number, share: boolean): Float32Array => {
  const accessor = head.accessors[index], view = accessor ? head.bufferViews[accessor.bufferView] : undefined, kind = accessor ? READ[accessor.componentType] : undefined;
  if (!accessor || !view || !kind) throw new Error(`Unreadable accessor ${index} in ${path}`);
  const wide = WIDE[accessor.type] ?? 1, stride = view.byteStride ?? wide * kind.bytes, start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0), out = new Float32Array(accessor.count * wide);
  for (let i = 0; i < accessor.count; i++) for (let k = 0; k < wide; k++) out[i * wide + k] = kind.read(body, start + i * stride + k * kind.bytes) / (share ? kind.full : 1);
  return out;
};

export function readSolids(path: string): GlbSolid[] {
  const model = openModel(path), { head } = model, pull = puller(model, path);
  const above = new Map(head.nodes.flatMap((node) => (node.children ?? []).map((child) => [head.nodes[child], node] as const)));
  const lifted = (position: Float32Array, node: GlbHead['nodes'][number]): Float32Array => {
    const placed = placedAt(position, node, false), parent = above.get(node);
    return parent ? lifted(placed, parent) : placed;
  };
  return head.nodes.flatMap((node) => (node.mesh === undefined ? [] : head.meshes[node.mesh]?.primitives ?? []).map(({ attributes, indices, material }): GlbSolid => ({
    name: node.name, material: head.materials?.[material ?? 0]?.name ?? '', index: Uint32Array.from(pull(indices, false)), position: lifted(pull(attributes['POSITION'] ?? -1, false), node),
  })));
}

export function readGlb(path: string, placed = false): GlbPart[] {
  const model = openModel(path), { head } = model, pull = puller(model, path);
  return head.nodes.flatMap((node) => (node.mesh === undefined ? [] : head.meshes[node.mesh]?.primitives ?? []).map((primitive): GlbPart => {
    const { POSITION, NORMAL, TEXCOORD_0, COLOR_0 } = primitive.attributes;
    if (POSITION === undefined || NORMAL === undefined || TEXCOORD_0 === undefined) throw new Error(`${node.name} lacks an attribute`);
    const colour = COLOR_0 === undefined ? null : pull(COLOR_0, true), wide = COLOR_0 === undefined ? 4 : WIDE[head.accessors[COLOR_0]?.type ?? 'VEC4'] ?? 4;
    const four = colour ? Float32Array.from({ length: colour.length / wide * 4 }, (_, i) => i % 4 < wide ? colour[Math.floor(i / 4) * wide + i % 4] ?? 1 : 1) : null;
    return { name: node.name, material: head.materials?.[primitive.material ?? 0]?.name ?? '', index: Uint32Array.from(pull(primitive.indices, false)), position: placed ? placedAt(pull(POSITION, false), node, false) : pull(POSITION, false), normal: placed ? placedAt(pull(NORMAL, true), node, true) : pull(NORMAL, true), uv: pull(TEXCOORD_0, true), colour: four };
  }));
}

export async function writeKit(source: string | readonly GlbPart[], to: string): Promise<{ readonly pieces: number; readonly triangles: number; readonly megabytes: number }> {
  await MeshoptEncoder.ready;
  const parts: PartSource[] = [], pieces: KitPiece[] = [];
  let triangles = 0;
  (typeof source === 'string' ? readGlb(source) : source).forEach((part, i) => {
    const count = part.position.length / 3, index = part.index, [order, unique] = MeshoptEncoder.reorderMesh(index, true, true);
    const low = [0, 1, 2].map((k) => part.position.reduce((least, value, at) => at % 3 === k ? Math.min(least, value) : least, Infinity)), high = [0, 1, 2].map((k) => part.position.reduce((most, value, at) => at % 3 === k ? Math.max(most, value) : most, -Infinity));
    const uvLow = [0, 1].map((k) => part.uv.reduce((least, value, at) => at % 2 === k ? Math.min(least, value) : least, Infinity)), uvHigh = [0, 1].map((k) => part.uv.reduce((most, value, at) => at % 2 === k ? Math.max(most, value) : most, -Infinity));
    const place = new Uint16Array(unique * 4), way = new Int8Array(unique * 4), at = new Uint16Array(unique * 2), tone = part.colour ? new Uint8Array(unique * 4) : null;
    const share = (value: number, least: number, most: number): number => most > least ? (value - least) / (most - least) : 0;
    for (let v = 0; v < count; v++) {
      const to = order[v] ?? 0xffffffff;
      if (to === 0xffffffff) continue;
      for (let k = 0; k < 3; k++) {
        place[to * 4 + k] = Math.round(share(part.position[v * 3 + k] ?? 0, low[k] ?? 0, high[k] ?? 1) * 65535);
        way[to * 4 + k] = Math.round((part.normal[v * 3 + k] ?? 0) * 127);
      }
      for (let k = 0; k < 2; k++) at[to * 2 + k] = Math.round(share(part.uv[v * 2 + k] ?? 0, uvLow[k] ?? 0, uvHigh[k] ?? 1) * 65535);
      if (tone && part.colour) for (let k = 0; k < 4; k++) tone[to * 4 + k] = Math.round((part.colour[v * 4 + k] ?? 1) * 255);
    }
    parts.push({ name: `${i}i`, values: index, squeeze: 'TRIANGLES' }, { name: `${i}p`, values: place, stride: 8, squeeze: 'ATTRIBUTES' }, { name: `${i}n`, values: way, stride: 4, squeeze: 'ATTRIBUTES' }, { name: `${i}t`, values: at, stride: 4, squeeze: 'ATTRIBUTES' });
    if (tone) parts.push({ name: `${i}c`, values: tone, stride: 4, squeeze: 'ATTRIBUTES' });
    pieces.push({ name: part.name, material: part.material, low, high, uvLow, uvHigh, toned: tone !== null });
    triangles += index.length / 3;
  });
  const note: KitNote = { pieces }, bytes = await writePack(to, note, parts);
  return { pieces: pieces.length, triangles, megabytes: +(bytes / 1048576).toFixed(2) };
}

const [, script, from, to] = process.argv;
if (script?.endsWith('coast/kit.ts') && from && to) console.log(JSON.stringify(await writeKit(from, to)));
