import { join } from 'node:path';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { readGlb, writeKit, type GlbPart } from './kit.ts';
import { trimmed } from './plants.ts';

export const SCANS = [
  { name: 'long', folder: 'namaqualand_cliff_02', levels: { near: 64000, mid: 11000, far: 1500 }, mirrored: true },
  { name: 'round', folder: 'cliff', levels: { near: 36000, mid: 7000, far: 900 }, mirrored: true },
  { name: 'layer', folder: 'rock_face_01', levels: { near: 19000, mid: 4500, far: 600 }, mirrored: true },
  { name: 'ledge', folder: 'rock_face_02', levels: { near: 14000, mid: 3000, far: 400 }, mirrored: false },
] as const;

const CUT = { error: 1, weights: { normal: 0.012, uv: 0.05 } } as const;

export function places(position: Float32Array): Uint32Array {
  const known = new Map<string, number>(), out = new Uint32Array(position.length / 3);
  for (let v = 0; v < out.length; v++) {
    const key = `${position[v * 3]},${position[v * 3 + 1]},${position[v * 3 + 2]}`, at = known.get(key) ?? v;
    known.set(key, at);
    out[v] = at;
  }
  return out;
}

export function openEdges({ index, position }: Pick<GlbPart, 'index' | 'position'>): number {
  const place = places(position), edges = new Map<string, number>();
  for (let i = 0; i < index.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = place[index[i + e] ?? 0] ?? 0, b = place[index[i + (e + 1) % 3] ?? 0] ?? 0, key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (a !== b) edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  return [...edges.values()].filter((count) => count === 1).length;
}

export function smoothed({ index, position }: Pick<GlbPart, 'index' | 'position'>): Float32Array {
  const place = places(position), sum = new Float32Array(position.length), out = new Float32Array(position.length);
  const at = (v: number, k: number): number => position[v * 3 + k] ?? 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a = 0, b = 0, c = 0] = index.subarray(i, i + 3), ux = at(b, 0) - at(a, 0), uy = at(b, 1) - at(a, 1), uz = at(b, 2) - at(a, 2), vx = at(c, 0) - at(a, 0), vy = at(c, 1) - at(a, 1), vz = at(c, 2) - at(a, 2);
    for (const v of [a, b, c]) for (const [k, value] of [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx].entries()) sum[(place[v] ?? v) * 3 + k] = (sum[(place[v] ?? v) * 3 + k] ?? 0) + value;
  }
  for (let v = 0; v < place.length; v++) {
    const from = (place[v] ?? v) * 3, long = Math.hypot(sum[from] ?? 0, sum[from + 1] ?? 0, sum[from + 2] ?? 0) || 1;
    for (let k = 0; k < 3; k++) out[v * 3 + k] = (sum[from + k] ?? 0) / long;
  }
  return out;
}

export function lighter(part: GlbPart, triangles: number): GlbPart {
  const count = part.position.length / 3, notes = new Float32Array(count * 5);
  if (part.index.length / 3 <= triangles) return part;
  for (let v = 0; v < count; v++) notes.set([part.normal[v * 3] ?? 0, part.normal[v * 3 + 1] ?? 0, part.normal[v * 3 + 2] ?? 0, part.uv[v * 2] ?? 0, part.uv[v * 2 + 1] ?? 0], v * 5);
  const { normal, uv } = CUT.weights, [index] = MeshoptSimplifier.simplifyWithAttributes(part.index, part.position, 3, notes, 5, [normal, normal, normal, uv, uv], null, triangles * 3, CUT.error);
  const made = { ...part, index: Uint32Array.from(index) };
  return trimmed({ ...made, normal: smoothed(made) }, made.index);
}

function settled(part: GlbPart): GlbPart {
  const low = [0, 1, 2].map((k) => part.position.reduce((least, value, i) => i % 3 === k ? Math.min(least, value) : least, Infinity)), high = [0, 1, 2].map((k) => part.position.reduce((most, value, i) => i % 3 === k ? Math.max(most, value) : most, -Infinity));
  const shift = [((low[0] ?? 0) + (high[0] ?? 0)) / 2, low[1] ?? 0, high[2] ?? 0];
  return { ...part, position: part.position.map((value, i) => value - (shift[i % 3] ?? 0)) };
}

const mirrored = (part: GlbPart): GlbPart => ({
  ...part,
  position: part.position.map((value, i) => i % 3 === 0 ? -value : value),
  normal: part.normal.map((value, i) => i % 3 === 0 ? -value : value),
  index: part.index.map((_, i, all) => all[i - i % 3 + (3 - i % 3) % 3] ?? 0),
});

const [, script, scans, to] = process.argv;
if (script?.endsWith('rock-levels.ts') && scans && to) {
  await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  const made = SCANS.flatMap(({ name, folder, levels, mirrored: twice }) => {
    const [scan] = readGlb(join(scans, folder, 'model.glb'), true);
    if (!scan) throw new Error(`${folder} holds no rock`);
    const rock = settled(scan), each = Object.entries(levels).map(([level, triangles]) => ({ ...lighter(rock, triangles), name: `${name}-a-${level}`, material: name }));
    return twice ? [...each, ...each.map((part) => ({ ...mirrored(part), name: part.name.replace('-a-', '-b-') }))] : each;
  });
  for (const part of made) console.log(part.name.padEnd(14), 'triangles', part.index.length / 3, 'open edges', openEdges(part));
  console.log(JSON.stringify(await writeKit(made, to)));
}
