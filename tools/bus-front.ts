import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { letterAt, PLATES, startsOf } from '../src/world/traffic-plates.ts';
import { closeModel, GL, GLB, openModel, type ModelHead } from './parcels.ts';

type Vec = readonly [number, number, number];
type Bend = readonly [x: number, z: number];

export const FRONT = {
  material: { name: 'Lamps', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.23 } },
  colours: {
    rubber: [0.016, 0.016, 0.017], black: [0.007, 0.007, 0.008], steel: [0.46, 0.47, 0.48], chrome: [0.8, 0.81, 0.82], bowl: [0.56, 0.57, 0.58], deep: [0.2, 0.205, 0.21], bulb: [1.1, 1.08, 1],
    amber: [1.7, 0.72, 0.06], plate: [0.78, 0.78, 0.75], ink: [0.012, 0.012, 0.013],
  },
  grille: { back: [[-0.905, 5.088], [-0.845, 5.105], [-0.529, 5.169], [-0.49, 5.174], [0.01, 5.176], [0.51, 5.174], [0.55, 5.169], [0.867, 5.105], [0.925, 5.088]], low: 0.562, high: 0.874, depth: 0.01 },
  slats: { path: [[-0.49, 5.19], [-0.24, 5.202], [0.01, 5.206], [0.26, 5.202], [0.51, 5.19]], from: 0.598, apart: 0.0465, count: 6, tall: 0.017, depth: 0.018 },
  posts: { at: [-0.5, 0.52], wide: 0.014, z: 5.196, low: 0.578, high: 0.858, depth: 0.03 },
  lamps: {
    centres: [0.632, 0.785], left: -0.021, y: 0.722, radius: 0.0725, slope: 0.212, middle: [0.7085, 5.1385], steps: 28,
    profile: [[1, 0, 0], [1, 0, 0.017], [1, -0.004, 0.022], [1, -0.0095, 0.02], [1, -0.011, 0.013], [0.5, 0, 0.0085], [0, 0.017, 0.005], [0, 0.0155, 0.012], [0, 0, 0.017]],
    bands: [['chrome', 'chrome', 1], ['chrome', 'chrome', 1], ['chrome', 'chrome', 1], ['deep', 'deep', 1], ['chrome', 'bowl', 0.78], ['bowl', 'deep', 0.78], ['bulb', 'bulb', 1], ['bulb', 'bulb', 1]],
  },
  trims: [
    { path: [[-0.954, 5.072], [-0.729, 5.16], [-0.477, 5.209], [0.01, 5.2205], [0.498, 5.209], [0.75, 5.16], [0.972, 5.072]], low: 0.852, high: 0.892, depth: 0.03 },
    { path: [[-0.95, 5.1], [-0.73, 5.156], [-0.48, 5.207], [0.01, 5.2215], [0.5, 5.207], [0.75, 5.156], [0.968, 5.109]], low: 0.528, high: 0.57, depth: 0.024 },
    { path: [[-0.954, 5.07], [-0.896, 5.102]], low: 0.56, high: 0.88, depth: 0.04 },
    { path: [[0.914, 5.102], [0.972, 5.07]], low: 0.56, high: 0.88, depth: 0.04 },
  ],
  board: { left: -0.424, right: 0.445, low: 2.303, high: 2.494, z: 5.0685, over: 0.003, text: '8 PORTO', pitch: 0.0205, dot: 0.0142, rows: 7 },
  number: { text: 'BN 936 SA', middle: [0.0105, 0.379], wide: 0.4, z: 5.2065, over: 0.003, across: 104, down: 24 },
  panel: { part: 'Paint', reach: 0.015, like: 0.6, places: [[0.67, 1.05, 5.18, 0.15, -0.23, 0.96], [0.91, 0.88, 5.11, 0.31, -0.11, 0.94], [1.02, 1.05, 5.01, 0.38, 0.07, 0.92]] },
  rods: {
    sides: 8, upright: 0.9,
    list: [
      { from: [-0.985, 2.015, 4.8], to: [-1.165, 1.99, 4.945], radius: 0.009 }, { from: [-0.995, 1.835, 4.8], to: [-1.165, 1.862, 4.945], radius: 0.009 },
      { from: [-0.522, 1.158, 5.13], to: [-0.522, 1.158, 5.224], radius: 0.015 }, { from: [0.542, 1.158, 5.13], to: [0.542, 1.158, 5.224], radius: 0.015 },
    ],
  },
  splinters: { reach: 0.06, at: [[-1.029, 2.106, 4.639], [-0.285, 0.804, -5.225], [0.306, 0.804, -5.225]] },
  screen: {
    loop: [
      [1.073, 1.273, 4.779, 74, 0.026], [1.067, 1.341, 4.709, 84, 0.026], [1.033, 2.197, 4.713, 84, 0.03], [1.018, 2.249, 4.761, 56, 0.05], [0.618, 2.257, 5.047, 18, 0.1], [-0.649, 2.257, 5.026, -18, 0.1], [-1.005, 2.25, 4.766, -56, 0.05],
      [-1.015, 2.198, 4.714, -84, 0.03], [-1.055, 1.343, 4.711, -84, 0.026], [-1.051, 1.273, 4.779, -74, 0.026], [-1.003, 1.223, 4.96, -50, 0.03], [-0.408, 1.227, 5.173, -10, 0.03], [0.636, 1.227, 5.146, 14, 0.03], [1.036, 1.226, 4.943, 52, 0.03],
    ],
    rise: 0.12, outside: 0.016, thick: 0.012, bevel: 0.006, foot: 0.001,
    post: { x: 0.0105, half: 0.018, low: [1.24, 5.1604], high: [2.17, 5.0475] },
  },
} as const;

const FONT: Readonly<Record<string, readonly string[]>> = {
  8: [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '], P: ['#### ', '#   #', '#   #', '#### ', '#    ', '#    ', '#    '], O: [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  R: ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #'], T: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  '], ' ': ['  ', '  ', '  ', '  ', '  ', '  ', '  '],
};

const plus = (a: Vec, b: Vec, by = 1): Vec => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};

interface Shape { readonly points: number[]; readonly normals: number[]; readonly colours: number[]; readonly index: number[] }

function corner(shape: Shape, at: Vec, normal: Vec, colour: Vec): number {
  shape.points.push(...at);
  shape.normals.push(...normal);
  shape.colours.push(...colour);
  return shape.points.length / 3 - 1;
}

function quad(shape: Shape, a: Vec, b: Vec, c: Vec, d: Vec, colour: Vec): void {
  const normal = unit(cross(plus(c, a, -1), plus(d, b, -1))), [i, j, k, l] = [a, b, c, d].map((at) => corner(shape, at, normal, colour));
  shape.index.push(i ?? 0, j ?? 0, k ?? 0, i ?? 0, k ?? 0, l ?? 0);
}

function slab(shape: Shape, path: readonly Bend[], low: number, high: number, depth: number, colour: Vec): void {
  path.slice(1).forEach(([x, z], i) => {
    const [fromX, fromZ] = path[i] ?? [x, z];
    quad(shape, [fromX, low, fromZ], [x, low, z], [x, high, z], [fromX, high, fromZ], colour);
    quad(shape, [fromX, high, fromZ], [x, high, z], [x, high, z - depth], [fromX, high, fromZ - depth], colour);
    quad(shape, [fromX, low, fromZ - depth], [x, low, z - depth], [x, low, z], [fromX, low, fromZ], colour);
    if (i === 0) quad(shape, [fromX, low, fromZ - depth], [fromX, low, fromZ], [fromX, high, fromZ], [fromX, high, fromZ - depth], colour);
    if (i === path.length - 2) quad(shape, [x, low, z], [x, low, z - depth], [x, high, z - depth], [x, high, z], colour);
  });
}

function rod(shape: Shape, from: Vec, to: Vec, radius: number, colour: Vec): void {
  const { sides, upright } = FRONT.rods, along = unit(plus(to, from, -1)), aside = unit(cross(along, Math.abs(along[1]) < upright ? [0, 1, 0] : [1, 0, 0])), up = cross(aside, along), first = shape.points.length / 3;
  for (let i = 0; i <= sides; i++) {
    const turn = i / sides * Math.PI * 2, way = plus([aside[0] * Math.cos(turn), aside[1] * Math.cos(turn), aside[2] * Math.cos(turn)], up, Math.sin(turn));
    for (const end of [from, to]) corner(shape, plus(end, way, radius), unit(way), colour);
  }
  for (let i = 0; i < sides; i++) {
    const a = first + i * 2;
    shape.index.push(a, a + 3, a + 1, a, a + 2, a + 3);
  }
  const cap = shape.points.length / 3;
  for (let i = 0; i < sides; i++) {
    const turn = i / sides * Math.PI * 2;
    corner(shape, plus(plus(plus(to, aside, Math.cos(turn) * radius), up, Math.sin(turn) * radius), along, 0), along, colour);
  }
  for (let i = 1; i < sides - 1; i++) shape.index.push(cap, cap + i, cap + i + 1);
}

function lamp(shape: Shape, at: Vec, across: Vec, out: Vec): void {
  const { radius: whole, steps, profile, bands } = FRONT.lamps;
  bands.forEach(([outside, inside, rib], band) => {
    const [fromShare, fromMore, fromH] = profile[band] ?? profile[0], [toShare, toMore, toH] = profile[band + 1] ?? profile[0], fromR = whole * fromShare + fromMore, toR = whole * toShare + toMore, outer = FRONT.colours[outside], inner = FRONT.colours[inside];
    const long = Math.hypot(toR - fromR, toH - fromH), side = (toH - fromH) / long, front = (fromR - toR) / long, first = shape.points.length / 3;
    for (let i = 0; i <= steps; i++) {
      const turn = i / steps * Math.PI * 2, way: Vec = [across[0] * Math.cos(turn), Math.sin(turn), across[2] * Math.cos(turn)], normal = unit(plus([way[0] * side, way[1] * side, way[2] * side], out, front)), shade = i % 2 === 0 ? 1 : rib;
      for (const [radius, high, tint] of [[fromR, fromH, outer], [toR, toH, inner]] as const) corner(shape, plus(plus(at, way, radius), out, high), normal, [tint[0] * shade, tint[1] * shade, tint[2] * shade]);
    }
    for (let i = 0; i < steps; i++) {
      const a = first + i * 2;
      shape.index.push(a, a + 2, a + 3, a, a + 3, a + 1);
    }
  });
}

function screen(shape: Shape): void {
  const { loop, rise, outside, thick, bevel, foot, post } = FRONT.screen, { rubber } = FRONT.colours;
  const rows = loop.map(([x, y, z, degrees, inside], i): readonly Vec[] => {
    const turn = degrees / 180 * Math.PI, out = unit([Math.sin(turn), rise, Math.cos(turn)]), before = loop[(i + loop.length - 1) % loop.length] ?? loop[0], after = loop[(i + 1) % loop.length] ?? loop[0];
    const inward = unit(cross(out, unit([after[0] - before[0], after[1] - before[1], after[2] - before[2]]))), at: Vec = [x, y, z];
    return ([[-outside, -bevel], [-outside + bevel, thick], [inside, thick], [inside + bevel, foot]] as const).map(([along, high]) => plus(plus(at, inward, along), out, high));
  });
  rows.forEach((row, i) => {
    const next = rows[(i + 1) % rows.length] ?? row;
    for (let k = 0; k < 3; k++) {
      const [a, b, c, d] = [row[k], next[k], next[k + 1], row[k + 1]];
      if (a && b && c && d) quad(shape, a, b, c, d, rubber);
    }
  });
  const { x, half, low: [lowY, lowZ], high: [highY, highZ] } = post, [left, right] = [x - half, x + half];
  quad(shape, [left, lowY, lowZ + thick], [right, lowY, lowZ + thick], [right, highY, highZ + thick], [left, highY, highZ + thick], rubber);
  quad(shape, [left, lowY, lowZ], [left, lowY, lowZ + thick], [left, highY, highZ + thick], [left, highY, highZ], rubber);
  quad(shape, [right, lowY, lowZ + thick], [right, lowY, lowZ], [right, highY, highZ], [right, highY, highZ + thick], rubber);
}

function board(shape: Shape): void {
  const { left, right, low, high, z, over, text, pitch, dot, rows: tall } = FRONT.board, { black, amber } = FRONT.colours, rows = Array.from({ length: tall }, (_, row) => [...text].map((letter) => FONT[letter]?.[row] ?? '').join(' ')), wide = rows[0]?.length ?? 0;
  quad(shape, [left, low, z], [right, low, z], [right, high, z], [left, high, z], black);
  rows.forEach((row, down) => [...row].forEach((mark, across) => {
    if (mark !== '#') return;
    const x = (left + right) / 2 + (across - (wide - 1) / 2) * pitch, y = (low + high) / 2 + ((tall - 1) / 2 - down) * pitch, h = dot / 2, front = z + over;
    quad(shape, [x - h, y - h, front], [x + h, y - h, front], [x + h, y + h, front], [x - h, y + h, front], amber);
  }));
}

function plate(shape: Shape): void {
  const { text, middle: [x, y], wide, z, over, across, down } = FRONT.number, { plate: white, ink } = FRONT.colours, { size, letter } = PLATES, scale = wide / size[0], half = size[1] * scale / 2;
  quad(shape, [x - wide / 2, y - half, z], [x + wide / 2, y - half, z], [x + wide / 2, y + half, z], [x - wide / 2, y + half, z], white);
  const stepX = size[0] / across, stepY = letter.tall / down, low = y - letter.tall * scale / 2, starts = startsOf(text), shapes = starts.map(({ letter: sign }) => letterAt(sign));
  const runsAt = (row: number): readonly string[] => {
    const runs: string[] = [];
    let from = -1;
    for (let column = 0; column <= across; column++) {
      const inked = column < across && starts.some(({ x: start }, i) => (shapes[i]?.((column + 0.5) * stepX - start, (row + 0.5) * stepY) ?? -1) > 0);
      if (inked && from < 0) from = column;
      if (!inked && from >= 0) {
        runs.push(`${from},${column}`);
        from = -1;
      }
    }
    return runs;
  };
  const open = new Map<string, number>();
  for (let row = 0; row <= down; row++) {
    const now = new Set(row < down ? runsAt(row) : []);
    for (const [run, since] of [...open]) if (!now.has(run)) {
      const [from = 0, to = 0] = run.split(',').map((column) => x - wide / 2 + Number(column) * stepX * scale), [bottom, top] = [low + since * stepY * scale, low + row * stepY * scale], front = z + over;
      quad(shape, [from, bottom, front], [to, bottom, front], [to, top, front], [from, top, front], ink);
      open.delete(run);
    }
    for (const run of now) if (!open.has(run)) open.set(run, row);
  }
}

export function busFront(): Shape {
  const shape: Shape = { points: [], normals: [], colours: [], index: [] }, { grille, slats, posts, lamps, trims, colours } = FRONT;
  slab(shape, grille.back, grille.low, grille.high, grille.depth, colours.black);
  for (let i = 0; i < slats.count; i++) slab(shape, slats.path, slats.from + i * slats.apart - slats.tall / 2, slats.from + i * slats.apart + slats.tall / 2, slats.depth, colours.steel);
  for (const x of posts.at) slab(shape, [[x - posts.wide / 2, posts.z], [x + posts.wide / 2, posts.z]], posts.low, posts.high, posts.depth, colours.steel);
  for (const trim of trims) slab(shape, trim.path, trim.low, trim.high, trim.depth, colours.rubber);
  for (const side of [-1, 1]) for (const centre of lamps.centres) {
    const [middle, z] = lamps.middle, across: Vec = [Math.cos(lamps.slope), 0, -side * Math.sin(lamps.slope)], out: Vec = [side * Math.sin(lamps.slope), 0, Math.cos(lamps.slope)], along = centre - middle;
    lamp(shape, [side * centre + (side < 0 ? -lamps.left : 0), lamps.y, z - along * Math.tan(lamps.slope)], across, out);
  }
  for (const { from, to, radius } of FRONT.rods.list) rod(shape, from, to, radius, colours.rubber);
  screen(shape);
  board(shape);
  plate(shape);
  return shape;
}

const named = (material: object | undefined, name: string): boolean => material !== undefined && 'name' in material && material.name === name;

function smoothPanel(head: ModelHead, body: Uint8Array): Uint8Array {
  const { part, reach, like, places } = FRONT.panel, made = Uint8Array.from(body), view = new DataView(made.buffer);
  for (const { primitives } of head.meshes) for (const primitive of primitives) {
    if (!('material' in primitive) || !named(head.materials?.[Number(primitive.material)], part)) continue;
    const [place, way] = [primitive.attributes.POSITION, primitive.attributes.NORMAL].map((at) => {
      const accessor = head.accessors[at ?? -1], held = head.bufferViews[accessor?.bufferView ?? -1];
      return { from: (held?.byteOffset ?? 0) + (accessor?.byteOffset ?? 0), step: held?.byteStride ?? 12, count: accessor?.count ?? 0 };
    });
    if (!place || !way) continue;
    const vecAt = ({ from, step }: { readonly from: number; readonly step: number }, i: number): Vec => [view.getFloat32(from + i * step, true), view.getFloat32(from + i * step + 4, true), view.getFloat32(from + i * step + 8, true)];
    for (let i = 0; i < place.count; i++) for (const [x, y, z, nx, ny, nz] of places) {
      const at = vecAt(place, i), own = vecAt(way, i), next = unit([nx, ny, nz]);
      if (Math.hypot(at[0] - x, at[1] - y, at[2] - z) > reach || own[0] * next[0] + own[1] * next[1] + own[2] * next[2] < like) continue;
      next.forEach((value, k) => view.setFloat32(way.from + i * way.step + k * 4, value, true));
    }
  }
  return made;
}

function withoutSplinters(head: ModelHead, body: Uint8Array): ModelHead {
  const { reach, at: spots } = FRONT.splinters, view = new DataView(body.buffer, body.byteOffset, body.byteLength), accessors = head.accessors.map((accessor) => ({ ...accessor }));
  for (const { primitives } of head.meshes) for (const { attributes, indices } of primitives) {
    const row = accessors[indices ?? -1], held = head.bufferViews[row?.bufferView ?? -1], place = accessors[attributes.POSITION ?? -1], points = head.bufferViews[place?.bufferView ?? -1];
    if (!row || !held || !place || !points) continue;
    const wide = row.componentType === GL.long ? 4 : 2, from = (held.byteOffset ?? 0) + (row.byteOffset ?? 0), start = (points.byteOffset ?? 0) + (place.byteOffset ?? 0), step = points.byteStride ?? 12;
    const read = (i: number): number => (wide === 4 ? view.getUint32(from + i * 4, true) : view.getUint16(from + i * 2, true)), write = (i: number, value: number): void => { if (wide === 4) view.setUint32(from + i * 4, value, true); else view.setUint16(from + i * 2, value, true); };
    const near = (i: number): boolean => spots.some((spot) => Math.hypot(...[0, 1, 2].map((k) => view.getFloat32(start + read(i) * step + k * 4, true) - (spot[k] ?? 0))) < reach);
    for (let t = row.count - 3; t >= 0; t -= 3) if (near(t) && near(t + 1) && near(t + 2)) {
      row.count -= 3;
      for (const k of [0, 1, 2]) write(t + k, read(row.count + k));
    }
  }
  return { ...head, accessors };
}

export function fitFront(file: Uint8Array): Uint8Array {
  const model = openModel(file), materials = model.head.materials ?? [], [mesh, ...rest] = model.head.meshes;
  if (!mesh || materials.some((material) => named(material, FRONT.material.name))) return file;
  const body = smoothPanel(model.head, model.body), head = withoutSplinters(model.head, body);
  const { points, normals, colours, index } = busFront(), count = points.length / 3, bufferViews: object[] = [...head.bufferViews], accessors: object[] = [...head.accessors], chunks: Uint8Array[] = [body];
  let at = body.length;
  const store = (rows: Float32Array | Uint16Array, type: string, size: number, target: number, extra: object = {}): number => {
    const bytes = new Uint8Array(rows.buffer, rows.byteOffset, rows.byteLength), pad = (GLB.align - bytes.length % GLB.align) % GLB.align;
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length, target });
    accessors.push({ bufferView: bufferViews.length - 1, componentType: rows instanceof Float32Array ? GL.float : GL.short, count: size, type, ...extra });
    chunks.push(bytes, new Uint8Array(pad));
    at += bytes.length + pad;
    return accessors.length - 1;
  };
  const side = (pick: (...values: number[]) => number, from: number): number[] => [0, 1, 2].map((k) => points.reduce((best, value, i) => (i % 3 === k ? pick(best, value) : best), from));
  const attributes = { POSITION: store(Float32Array.from(points), 'VEC3', count, GL.rows, { min: side(Math.min, Infinity), max: side(Math.max, -Infinity) }), NORMAL: store(Float32Array.from(normals), 'VEC3', count, GL.rows), COLOR_0: store(Float32Array.from(colours), 'VEC3', count, GL.rows) };
  const primitive = { attributes, indices: store(Uint16Array.from(index), 'SCALAR', index.length, GL.corners), material: materials.length }, made = new Uint8Array(at);
  let to = 0;
  for (const chunk of chunks) {
    made.set(chunk, to);
    to += chunk.length;
  }
  return closeModel({ head: { ...head, materials: [...materials, FRONT.material], meshes: [{ ...mesh, primitives: [...mesh.primitives, primitive] }, ...rest], accessors, bufferViews, buffers: [{ byteLength: at }] } as ModelHead, body: made });
}

if (process.argv[1] && basename(process.argv[1]) === 'bus-front.ts') for (const path of process.argv.slice(2)) {
  const before = readFileSync(path), after = fitFront(before);
  writeFileSync(path, after);
  console.log(basename(path), `${before.length} to ${after.length} bytes`, busFront().index.length / 3, 'triangles added');
}
