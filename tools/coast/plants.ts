import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import { clamp, smoothstep } from '../../sim/math.ts';
import { seededRandom } from '../../src/world/random.ts';
import { readGlb, writeKit, type GlbPart } from './kit.ts';

type Level = 'near' | 'mid' | 'far' | 'speck';

interface Species {
  readonly scan: string;
  readonly nodes: Readonly<Record<string, string>>;
  readonly leaf: RegExp;
  readonly sheets: Readonly<Record<string, { readonly colour: string; readonly alpha?: string; readonly normal: string; readonly size: number }>>;
  readonly budget: Readonly<Record<Level, readonly [number, number]>>;
  readonly tall: number;
}

const BUSH = { near: [15000, 5200], mid: [3600, 700], far: [620, 60], speck: [130, 0] } as const, SMALL = { near: [5200, 1600], mid: [1400, 260], far: [280, 0], speck: [70, 0] } as const, TREE = { near: [52000, 14000], mid: [13000, 3000], far: [2200, 420], speck: [420, 60] } as const;
const own = (scan: string, size = 1024): Species['sheets'][string] => ({ colour: `${scan}_diff_2k.jpg`, alpha: 'Alpha_2k.png', normal: `${scan}_nor_gl_2k.jpg`, size });

export const SPECIES: Readonly<Record<string, Species>> = {
  lucida: { scan: 'searsia_lucida', nodes: { a: 'searsia_lucida_a_LOD0', b: 'searsia_lucida_b_LOD0', c: 'searsia_lucida_c_LOD0', d: 'searsia_lucida_d_LOD0', e: 'searsia_lucida_e_LOD0' }, leaf: /leaves/, sheets: { leaf: own('searsia_lucida') }, budget: BUSH, tall: 2 },
  burchell: { scan: 'searsia_burchellii', nodes: { a: 'searsia_burchellii_large_LOD0', b: 'searsia_burchellii_medium_LOD0', c: 'searsia_burchellii_small_LOD0' }, leaf: /leaves/, sheets: { leaf: own('searsia_burchellii') }, budget: BUSH, tall: 2.6 },
  rooibos: { scan: 'wild_rooibos_bush', nodes: { a: 'wild_rooibos_bush_a', b: 'wild_rooibos_bush_b', c: 'wild_rooibos_bush_c' }, leaf: /leaves/, sheets: { leaf: own('wild_rooibos_bush') }, budget: SMALL, tall: 0.5 },
  didelta: { scan: 'didelta_spinosa', nodes: { a: 'didelta_spinosa_large_LOD0', b: 'didelta_spinosa_medium_LOD0', c: 'didelta_spinosa_small_LOD0' }, leaf: /./, sheets: { leaf: own('didelta_spinosa') }, budget: BUSH, tall: 1.4 },
  straw: { scan: 'grass_medium_02', nodes: { a: 'grass_medium_02_a', b: 'grass_medium_02_b', c: 'grass_medium_02_c', d: 'grass_medium_02_d', e: 'grass_medium_02_e' }, leaf: /./, sheets: { leaf: { ...own('grass_medium_02'), colour: 'dry_diff_2k.png' } }, budget: { near: [1500, 0], mid: [420, 0], far: [110, 0], speck: [40, 0] }, tall: 0.3 },
};

export const LEAVES = { widen: 0.46, most: 5.5, dome: 0.5, sink: [0.34, 1], inside: 0.42 } as const;
const LEVELS: readonly Level[] = ['near', 'mid', 'far', 'speck'];

function islands(index: Uint32Array, count: number): { readonly of: Uint32Array; readonly total: number } {
  const parent = Uint32Array.from({ length: count }, (_, i) => i), root = (i: number): number => {
    let at = i;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at] ?? at] ?? at;
      at = parent[at] ?? at;
    }
    return at;
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i] ?? 0), b = root(index[i + 1] ?? 0), c = root(index[i + 2] ?? 0);
    parent[b] = a;
    parent[c] = a;
  }
  const names = new Map<number, number>(), of = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const at = root(i);
    if (!names.has(at)) names.set(at, names.size);
    of[i] = names.get(at) ?? 0;
  }
  return { of, total: names.size };
}

function crown(parts: readonly GlbPart[]): { readonly middle: readonly number[]; readonly reach: readonly number[] } {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const { position } of parts) for (let i = 0; i < position.length; i++) {
    const k = i % 3, value = position[i] ?? 0;
    low[k] = Math.min(low[k] ?? value, value);
    high[k] = Math.max(high[k] ?? value, value);
  }
  return { middle: low.map((value, k) => (value + (high[k] ?? 0)) / 2), reach: low.map((value, k) => Math.max(0.01, ((high[k] ?? 0) - value) / 2)) };
}

function dressed(part: GlbPart, name: string, leafy: boolean, shape: ReturnType<typeof crown>, tall: number): GlbPart {
  const count = part.position.length / 3, colour = new Float32Array(count * 4), normal = Float32Array.from(part.normal), [mx = 0, my = 0, mz = 0] = shape.middle, [rx = 1, ry = 1, rz = 1] = shape.reach;
  for (let i = 0; i < count; i++) {
    const x = ((part.position[i * 3] ?? 0) - mx) / rx, y = ((part.position[i * 3 + 1] ?? 0) - my) / ry, z = ((part.position[i * 3 + 2] ?? 0) - mz) / rz, out = Math.hypot(x, y, z), up = clamp(y * 0.5 + 0.5, 0, 1);
    const open = LEAVES.inside + (1 - LEAVES.inside) * smoothstep(0.2, 1.05, out), light = open * (0.55 + 0.45 * smoothstep(0, 0.8, up));
    colour.set([light, clamp((part.position[i * 3 + 1] ?? 0) / tall, 0, 1), leafy ? 1 : 0, 1], i * 4);
    if (!leafy) continue;
    const n = [0, 1, 2].map((k) => normal[i * 3 + k] ?? 0), dome = [x / Math.max(out, 0.001), Math.max(y, -0.2) / Math.max(out, 0.001) + 0.35, z / Math.max(out, 0.001)], side = Math.sign((n[0] ?? 0) * (dome[0] ?? 0) + (n[1] ?? 0) * (dome[1] ?? 0) + (n[2] ?? 0) * (dome[2] ?? 0)) || 1;
    const mixed = n.map((value, k) => value * side * (1 - LEAVES.dome) + (dome[k] ?? 0) * LEAVES.dome), length = Math.hypot(...mixed) || 1;
    normal.set(mixed.map((value) => value / length), i * 3);
  }
  return { ...part, name, material: leafy ? 'leaf' : 'wood', normal, colour };
}

export function trimmed(part: GlbPart, index: Uint32Array, position = part.position): GlbPart {
  const [order, unique] = MeshoptSimplifier.compactMesh(index), pull = (values: Float32Array, wide: number): Float32Array => {
    const out = new Float32Array(unique * wide);
    for (let i = 0; i < order.length; i++) {
      const to = order[i] ?? 0xffffffff;
      if (to !== 0xffffffff) for (let k = 0; k < wide; k++) out[to * wide + k] = values[i * wide + k] ?? 0;
    }
    return out;
  };
  return { ...part, index, position: pull(position, 3), normal: pull(part.normal, 3), uv: pull(part.uv, 2), colour: part.colour ? pull(part.colour, 4) : null };
}

export function simplified(part: GlbPart, triangles: number, error: number): GlbPart {
  if (part.index.length / 3 <= triangles) return part;
  const attributes = new Float32Array(part.position.length / 3 * 5);
  for (let i = 0; i < attributes.length / 5; i++) attributes.set([part.normal[i * 3] ?? 0, part.normal[i * 3 + 1] ?? 0, part.normal[i * 3 + 2] ?? 0, part.uv[i * 2] ?? 0, part.uv[i * 2 + 1] ?? 0], i * 5);
  const [index] = MeshoptSimplifier.simplifyWithAttributes(part.index, part.position, 3, attributes, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, triangles * 3, error, ['Prune']);
  return trimmed(part, Uint32Array.from(index));
}

function thinned(part: GlbPart, triangles: number, seed: number): GlbPart {
  const { of, total } = islands(part.index, part.position.length / 3), each = part.index.length / 3 / total, flat = each > 4 && triangles / total < each * 0.8 ? simplified(part, Math.max(triangles, Math.min(part.index.length / 3, total * 2)), 0.6) : part;
  const loose = flat === part ? { of, total } : islands(flat.index, flat.position.length / 3), share = Math.min(1, triangles / (flat.index.length / 3));
  if (share >= 1) return flat;
  const random = seededRandom(seed), keep = Uint8Array.from({ length: loose.total }, () => random() < share ? 1 : 0), centres = new Float64Array(loose.total * 4), position = Float32Array.from(flat.position), wide = Math.min(LEAVES.most, share ** -LEAVES.widen);
  for (let i = 0; i < loose.of.length; i++) {
    const at = (loose.of[i] ?? 0) * 4;
    for (let k = 0; k < 3; k++) centres[at + k] = (centres[at + k] ?? 0) + (flat.position[i * 3 + k] ?? 0);
    centres[at + 3] = (centres[at + 3] ?? 0) + 1;
  }
  for (let i = 0; i < loose.of.length; i++) {
    const at = (loose.of[i] ?? 0) * 4, held = centres[at + 3] || 1;
    for (let k = 0; k < 3; k++) {
      const middle = (centres[at + k] ?? 0) / held;
      position[i * 3 + k] = middle + ((flat.position[i * 3 + k] ?? 0) - middle) * wide;
    }
  }
  const index: number[] = [];
  for (let i = 0; i < flat.index.length; i += 3) if (keep[loose.of[flat.index[i] ?? 0] ?? 0]) index.push(flat.index[i] ?? 0, flat.index[i + 1] ?? 0, flat.index[i + 2] ?? 0);
  return trimmed(flat, Uint32Array.from(index), position);
}

export function joined(parts: readonly GlbPart[]): GlbPart | null {
  const [first] = parts;
  if (!first) return null;
  const add = (pick: (part: GlbPart) => Float32Array): Float32Array => {
    const out = new Float32Array(parts.reduce((sum, part) => sum + pick(part).length, 0));
    let at = 0;
    for (const part of parts) {
      out.set(pick(part), at);
      at += pick(part).length;
    }
    return out;
  };
  const index: number[] = [];
  let base = 0;
  for (const part of parts) {
    for (const i of part.index) index.push(i + base);
    base += part.position.length / 3;
  }
  return { ...first, index: Uint32Array.from(index), position: add((part) => part.position), normal: add((part) => part.normal), uv: add((part) => part.uv), colour: add((part) => part.colour ?? new Float32Array()) };
}

export function paintSheet(folder: string, sheet: Species['sheets'][string], colourTo: string, normalTo: string): void {
  const { size } = sheet, run = (command: string, args: readonly string[], input?: Buffer): Buffer => {
    const result = spawnSync(command, args, { maxBuffer: 1 << 28, ...(input ? { input } : {}) });
    if (result.error || result.status !== 0) throw result.error ?? new Error(`${command}: ${result.stderr.toString()}`);
    return result.stdout;
  };
  const read = (file: string, format: string): Buffer => run('ffmpeg', ['-v', 'error', '-i', join(folder, file), '-vf', `scale=${size}:${size}:flags=area`, '-f', 'rawvideo', '-pix_fmt', format, '-']);
  const colour = read(sheet.colour, 'rgb24'), cover = sheet.alpha ? read(sheet.alpha, 'gray') : Buffer.alloc(size * size, 255);
  let level = new Float32Array(size * size * 4), side = size;
  for (let i = 0; i < size * size; i++) {
    const share = (cover[i] ?? 0) / 255, solid = share > 0.6 ? share : 0;
    level.set([(colour[i * 3] ?? 0) * solid, (colour[i * 3 + 1] ?? 0) * solid, (colour[i * 3 + 2] ?? 0) * solid, solid], i * 4);
  }
  const stack = [level];
  while (side > 1) {
    const half = side / 2, next = new Float32Array(half * half * 4);
    for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) for (let k = 0; k < 4; k++) next[(y * half + x) * 4 + k] = (level[(y * 2 * side + x * 2) * 4 + k] ?? 0) + (level[(y * 2 * side + x * 2 + 1) * 4 + k] ?? 0) + (level[((y * 2 + 1) * side + x * 2) * 4 + k] ?? 0) + (level[((y * 2 + 1) * side + x * 2 + 1) * 4 + k] ?? 0);
    stack.push(next);
    level = next;
    side = half;
  }
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    for (let depth = 0; depth < stack.length; depth++) {
      const at = ((y >> depth) * (size >> depth) + (x >> depth)) * 4, held = stack[depth], weight = held?.[at + 3] ?? 0;
      if (!held || weight <= 0.3) continue;
      for (let k = 0; k < 3; k++) pixels[(y * size + x) * 4 + k] = Math.round((held[at + k] ?? 0) / weight);
      break;
    }
    pixels[(y * size + x) * 4 + 3] = cover[y * size + x] ?? 0;
  }
  const png = run('ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${size}x${size}`, '-i', '-', '-f', 'image2pipe', '-c:v', 'png', '-'], pixels);
  run('cwebp', ['-quiet', '-q', '86', '-alpha_q', '92', '-exact', '-o', colourTo, '--', '-'], png);
  run('cwebp', ['-quiet', '-q', '84', '-sharp_yuv', '-resize', String(size), String(size), join(folder, sheet.normal), '-o', normalTo]);
}

const [, script, scans, only] = process.argv;
if (script?.endsWith('coast/plants.ts') && scans) {
  const to = 'public/mirage/scans';
  mkdirSync(to, { recursive: true });
  await MeshoptSimplifier.ready;
  for (const [name, plant] of Object.entries(SPECIES)) {
    if (only && !only.split(',').includes(name)) continue;
    const folder = join(scans, plant.scan), model = readGlb(join(folder, `${plant.scan}.gltf`)), kit: GlbPart[] = [];
    for (const [sheet, note] of Object.entries(plant.sheets)) paintSheet(join(folder, 'textures'), note, `${to}/${name}-${sheet}-colour.webp`, `${to}/${name}-${sheet}-normal.webp`);
    Object.entries(plant.nodes).forEach(([variant, node], v) => {
      const raw = model.filter((part) => part.name === node), shape = crown(raw.filter((part) => plant.leaf.test(part.material))), parts = raw.map((part) => ({ leafy: plant.leaf.test(part.material), twig: /twig|branch/.test(part.material), part }));
      const leaves = parts.filter(({ leafy }) => leafy).map(({ part }) => dressed(part, '', true, shape, plant.tall)), wood = parts.filter(({ leafy }) => !leafy).map(({ part }) => dressed(part, '', false, shape, plant.tall));
      const most = Math.max(...raw.map(({ position }) => position.length));
      for (const level of LEVELS) {
        const [leafy, woody] = plant.budget[level], share = v === 0 || most === 0 ? 1 : clamp(raw.reduce((sum, part) => sum + part.index.length, 0) / Math.max(1, model.filter((part) => part.name === Object.values(plant.nodes)[0]).reduce((sum, part) => sum + part.index.length, 0)), 0.3, 1.2);
        const crownMesh = joined(leaves.map((part) => thinned(part, Math.round(leafy * share / leaves.length), 7 + v)));
        const total = wood.reduce((sum, part) => sum + part.index.length, 0), limbs = woody > 0 ? joined(wood.map((part) => simplified(part, Math.round(woody * share * part.index.length / Math.max(1, total)), level === 'near' ? 0.02 : 0.2)).filter((part) => part.index.length > 0)) : null;
        for (const made of [crownMesh, limbs]) if (made && made.index.length > 0) kit.push({ ...made, name: `${name}-${variant}-${level}`, material: made.material === 'wood' && !('wood' in plant.sheets) ? 'leaf' : made.material });
      }
    });
    console.log(name, JSON.stringify(await writeKit(kit, `${to}/${name}.bin`)), kit.map((part) => `${part.name}:${part.material[0]}${part.index.length / 3}`).join(' '));
  }
}
