import { readFileSync } from 'node:fs';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { RIVAL_PACK, type RivalNote, type RivalPiece, type RivalShape } from '../src/world/rival-pack.ts';
import { readGlb, type GlbPart } from './coast/kit.ts';
import { writePack, type PartSource } from './coast/pack.ts';

const PACKING = {
  error: 0.0022,
  steady: { normal: 9 * 0.45, shade: 9 * 0.45, uv: 9 * 0.02 },
  steadyPaint: { normal: 9 * 1.6, shade: 9 * 1.3, uv: 9 * 0.02 },
  least: 0.02,
  attributeStride: 6,
} as const;

export interface RivalSource {
  readonly from: string;
  readonly to: string;
  readonly hubs: RivalNote['hubs'];
  readonly shape?: RivalShape;
  readonly finishes?: RivalNote['finishes'];
  readonly errors: Readonly<Record<string, number>>;
  readonly merged: Readonly<Record<string, string>>;
  readonly whole?: readonly string[];
  partOf(name: string): RivalPiece['part'] | null;
}

interface Shaded {
  readonly part: GlbPart;
  readonly shade: Float32Array | null;
}

interface Head {
  readonly nodes: readonly { readonly mesh?: number }[];
  readonly meshes: readonly { readonly primitives: readonly { readonly attributes: Readonly<Record<string, number>> }[] }[];
  readonly accessors: readonly { readonly bufferView: number; readonly byteOffset?: number; readonly componentType: number; readonly count: number }[];
  readonly bufferViews: readonly { readonly byteOffset?: number; readonly byteStride?: number }[];
}

function shades(path: string): (Float32Array | null)[] {
  const file = readFileSync(path), length = file.readUInt32LE(12), head = JSON.parse(file.toString('utf8', 20, 20 + length)) as Head, start = 28 + length;
  return head.nodes.flatMap((node) => (node.mesh === undefined ? [] : head.meshes[node.mesh]?.primitives ?? []).map(({ attributes }) => {
    const accessor = head.accessors[attributes['_AO'] ?? -1], view = accessor ? head.bufferViews[accessor.bufferView] : undefined;
    if (!accessor || !view) return null;
    const wide = accessor.componentType === 5126 ? 4 : accessor.componentType === 5123 ? 2 : 1, stride = view.byteStride ?? wide, at = start + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return Float32Array.from({ length: accessor.count }, (_, i) => {
      const place = at + i * stride;
      return wide === 4 ? file.readFloatLE(place) : wide === 2 ? file.readUInt16LE(place) / 65535 : file.readUInt8(place) / 255;
    });
  }));
}

function join(list: readonly Shaded[]): Shaded {
  const total = list.reduce((sum, { part }) => sum + part.position.length / 3, 0), first = list[0]?.part;
  if (!first) throw new Error('nothing to join');
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), uv = new Float32Array(total * 2), shade = new Float32Array(total).fill(1), index: number[] = [];
  let at = 0;
  for (const { part, shade: own } of list) {
    position.set(part.position, at * 3);
    normal.set(part.normal, at * 3);
    uv.set(part.uv, at * 2);
    if (own) shade.set(own, at);
    for (const corner of part.index) index.push(corner + at);
    at += part.position.length / 3;
  }
  return { part: { ...first, position, normal, uv, index: Uint32Array.from(index), colour: null }, shade };
}

function thin({ part, shade }: Shaded, error: number, { normal, shade: dark, uv }: { readonly normal: number; readonly shade: number; readonly uv: number }): Uint32Array {
  if (error <= 0) return part.index;
  const count = part.position.length / 3, stride = PACKING.attributeStride, notes = new Float32Array(count * stride);
  for (let i = 0; i < count; i++) notes.set([part.normal[i * 3] ?? 0, part.normal[i * 3 + 1] ?? 0, part.normal[i * 3 + 2] ?? 0, part.uv[i * 2] ?? 0, part.uv[i * 2 + 1] ?? 0, shade?.[i] ?? 1], i * stride);
  const scale = MeshoptSimplifier.getScale(part.position, 3);
  const [index] = MeshoptSimplifier.simplifyWithAttributes(part.index, part.position, 3, notes, stride, [normal, normal, normal, uv, uv, dark].map((weight) => weight * error / scale), null, Math.ceil(part.index.length * PACKING.least / 3) * 3, error / scale, ['Prune']);
  return index;
}

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const id = process.argv[2] ?? 'strada', { SOURCE } = await import(`./rivals/${id}.ts`) as { readonly SOURCE: RivalSource }, from = process.argv[3] ?? SOURCE.from;
const found = readGlb(from, true), shade = shades(from), groups = new Map<string, { piece: RivalPiece; list: Shaded[] }>();
found.forEach((part, i) => {
  const place = SOURCE.partOf(part.name);
  if (!place) return;
  const material = place === 'body' ? part.material : SOURCE.merged[part.material] ?? part.material, name = `${place}-${material}`;
  const group = groups.get(name) ?? { piece: { name, part: place, material }, list: [] };
  group.list.push({ part, shade: shade[i] ?? null });
  groups.set(name, group);
});
const parts: PartSource[] = [], pieces: RivalPiece[] = [], { errors } = SOURCE;
let before = 0, after = 0;
for (const { piece, list } of groups.values()) {
  const joined = join(list), index = SOURCE.whole?.includes(piece.material) ? joined.part.index : thin(joined, errors[piece.material] ?? PACKING.error, piece.material === 'Paint' ? PACKING.steadyPaint : PACKING.steady), [order, unique] = MeshoptEncoder.reorderMesh(index, true, true), { position, normal, uv } = joined.part;
  const place = new Int16Array(unique * 4), way = new Int8Array(unique * 4), at = new Float32Array(unique * 2);
  order.forEach((to, from) => {
    if (to === 0xffffffff) return;
    for (let k = 0; k < 3; k++) {
      place[to * 4 + k] = Math.round((position[from * 3 + k] ?? 0) / RIVAL_PACK.metresPerUnit);
      way[to * 4 + k] = Math.round((normal[from * 3 + k] ?? 0) * 127);
    }
    place[to * 4 + 3] = Math.round((joined.shade?.[from] ?? 1) * 32767);
    at.set([uv[from * 2] ?? 0, uv[from * 2 + 1] ?? 0], to * 2);
  });
  parts.push(
    { name: `${piece.name}-index`, values: index, squeeze: 'TRIANGLES' }, { name: `${piece.name}-place`, values: place, stride: 8, squeeze: 'ATTRIBUTES' },
    { name: `${piece.name}-way`, values: way, stride: 4, squeeze: 'ATTRIBUTES' }, { name: `${piece.name}-uv`, values: at, stride: 8, squeeze: 'ATTRIBUTES' },
  );
  pieces.push(piece);
  before += joined.part.index.length / 3;
  after += index.length / 3;
  console.log(piece.name, joined.part.index.length / 3, '->', index.length / 3);
}
const note: RivalNote = { pieces, hubs: SOURCE.hubs, ...(SOURCE.shape ? { shape: SOURCE.shape } : {}), ...(SOURCE.finishes ? { finishes: SOURCE.finishes } : {}) };
console.log(before, '->', after, `${((await writePack(SOURCE.to, note, parts)) / 1048576).toFixed(2)} MB`);
