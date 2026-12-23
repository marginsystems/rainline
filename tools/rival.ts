import { readFileSync } from 'node:fs';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { RIVAL_PACK, type RivalNote, type RivalPiece } from '../src/world/rival-pack.ts';
import { readGlb, type GlbPart } from './coast/kit.ts';
import { writePack, type PartSource } from './coast/pack.ts';

const RIVAL = {
  from: 'public/models/strada.glb',
  to: `public/${RIVAL_PACK.file}`,
  error: 0.0022,
  errors: { Paint: 0.0007, Glass: 0.0009, Rim: 0.0032, Titanium: 0.006, Ceramic: 0.006, Brass: 0.006, Mesh: 0.004, TipMetal: 0.003, Tyre: 0.0016 },
  steady: { normal: 9 * 0.45, shade: 9 * 0.45, uv: 9 * 0.02 },
  steadyPaint: { normal: 9 * 1.6, shade: 9 * 1.3, uv: 9 * 0.02 },
  least: 0.02,
  hubs: { front: [-0.896, 0.34, 1.325], rear: [-0.929, 0.362, -1.325] },
  front: ['BrakeRotor', 'Forging.001', 'Forging.005', 'Forging.009', 'Rim', 'Trim', 'Tyre'],
  rear: ['BrakeRotor.001', 'Forging', 'Forging.004', 'Forging.008', 'Rim.001', 'Trim.001', 'Tyre.001'],
  otherWheels: /^(Caliper|BrakeRotor|Forging|Rim|Trim|Tyre)(\.\d+)?$/,
  merged: { Trim: 'Rim', BrakeRotor: 'Rim', Titanium: 'Rim' } as Readonly<Record<string, string>>,
  attributeStride: 6,
} as const;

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
  const count = part.position.length / 3, stride = RIVAL.attributeStride, notes = new Float32Array(count * stride);
  for (let i = 0; i < count; i++) notes.set([part.normal[i * 3] ?? 0, part.normal[i * 3 + 1] ?? 0, part.normal[i * 3 + 2] ?? 0, part.uv[i * 2] ?? 0, part.uv[i * 2 + 1] ?? 0, shade?.[i] ?? 1], i * stride);
  const scale = MeshoptSimplifier.getScale(part.position, 3);
  const [index] = MeshoptSimplifier.simplifyWithAttributes(part.index, part.position, 3, notes, stride, [normal, normal, normal, uv, uv, dark].map((weight) => weight * error / scale), null, Math.ceil(part.index.length * RIVAL.least / 3) * 3, error / scale, ['Prune']);
  return index;
}

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const found = readGlb(RIVAL.from, true), shade = shades(RIVAL.from), groups = new Map<string, { piece: RivalPiece; list: Shaded[] }>();
found.forEach((part, i) => {
  const wheel = (RIVAL.front as readonly string[]).includes(part.name) ? 'front' : (RIVAL.rear as readonly string[]).includes(part.name) ? 'rear' : null;
  if (!wheel && RIVAL.otherWheels.test(part.name)) return;
  const place = wheel ?? 'body', material = wheel ? RIVAL.merged[part.material] ?? part.material : part.material, name = `${place}-${material}`;
  const group = groups.get(name) ?? { piece: { name, part: place, material }, list: [] };
  group.list.push({ part, shade: shade[i] ?? null });
  groups.set(name, group);
});
const parts: PartSource[] = [], pieces: RivalPiece[] = [], errors: Readonly<Record<string, number>> = RIVAL.errors;
let before = 0, after = 0;
for (const { piece, list } of groups.values()) {
  const joined = join(list), index = thin(joined, errors[piece.material] ?? RIVAL.error, piece.material === 'Paint' ? RIVAL.steadyPaint : RIVAL.steady), [order, unique] = MeshoptEncoder.reorderMesh(index, true, true), { position, normal, uv } = joined.part;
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
const note: RivalNote = { pieces, hubs: RIVAL.hubs };
console.log(before, '->', after, `${((await writePack(RIVAL.to, note, parts)) / 1048576).toFixed(2)} MB`);
