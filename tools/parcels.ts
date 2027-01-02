import { readdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { allOf, keepIn, type Keep } from './kept.ts';

export const PARCELS = {
  models: /^(small\/)?(models\/(strada|cockpit|helicopter|craft-kit(-light)?|traffic\/[^/]+)|circuit\/axle|voyage\/kit\/(forms|voyage-kit(-light)?)|mirage\/(landmarks\/[^/]+|launch\/launch))\.glb$/,
  data: /^(models\/(rival(-[^/]+)?|craft-lids)|mirage\/.+)\.bin$/,
  level: 9,
  bits: { way: 12, other: 16 },
  ways: ['NORMAL', 'TANGENT'],
  picture: { from: 'image/png', to: 'image/webp', depth: 'uchar', effort: 6 },
} as const;

export const GLB = { mark: 0x46546c67, version: 2, json: 0x4e4f534a, body: 0x004e4942, header: 12, chunk: 8, align: 4 } as const;
export const GL = { byte: 5121, short: 5123, long: 5125, float: 5126, rows: 34962, corners: 34963, shortMost: 65536 } as const;
const SQUEEZE = 'EXT_meshopt_compression', FLOAT = GL.float, TRIANGLES = 4, INDEX = 'index';
const WIDE: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const BYTES: Readonly<Record<number, number>> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

interface Squeezed {
  readonly buffer: number;
  readonly byteOffset: number;
  readonly byteLength: number;
  readonly byteStride: number;
  readonly count: number;
  readonly mode: 'ATTRIBUTES' | 'TRIANGLES';
  readonly filter?: 'EXPONENTIAL';
}

interface View {
  readonly buffer: number;
  readonly byteOffset?: number;
  readonly byteLength: number;
  readonly byteStride?: number;
  readonly target?: number;
  readonly extensions?: { readonly [SQUEEZE]?: Squeezed };
}

interface Accessor {
  readonly bufferView: number;
  readonly byteOffset?: number;
  readonly componentType: number;
  readonly count: number;
  readonly type: string;
}

export interface ModelHead {
  readonly accessors: readonly Accessor[];
  readonly bufferViews: readonly View[];
  readonly buffers: readonly { readonly byteLength: number }[];
  readonly images?: readonly { readonly bufferView: number; readonly mimeType?: string }[];
  readonly textures?: readonly { readonly source?: number }[];
  readonly materials?: readonly object[];
  readonly meshes: readonly { readonly primitives: readonly { readonly attributes: Readonly<Record<string, number>>; readonly indices?: number; readonly mode?: number }[] }[];
  readonly extensionsUsed?: readonly string[];
  readonly extensionsRequired?: readonly string[];
}

export interface Model {
  readonly head: ModelHead;
  readonly body: Uint8Array;
}

const aligned = (bytes: number): number => Math.ceil(bytes / GLB.align) * GLB.align;

export function openModel(file: Uint8Array): Model {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength), length = view.getUint32(GLB.header, true), from = GLB.header + GLB.chunk;
  if (view.getUint32(0, true) !== GLB.mark) throw new Error('Not a model');
  return { head: JSON.parse(new TextDecoder().decode(file.subarray(from, from + length))) as ModelHead, body: file.subarray(from + length + GLB.chunk) };
}

export function closeModel({ head, body }: Model): Uint8Array {
  const text = Buffer.from(JSON.stringify(head)), words = aligned(text.length), bytes = aligned(body.length), out = Buffer.alloc(GLB.header + GLB.chunk * 2 + words + bytes);
  [GLB.mark, GLB.version, out.length, words, GLB.json].forEach((value, i) => out.writeUInt32LE(value, i * 4));
  out.fill(' ', GLB.header + GLB.chunk, GLB.header + GLB.chunk + words);
  out.set(text, GLB.header + GLB.chunk);
  out.writeUInt32LE(bytes, GLB.header + GLB.chunk + words);
  out.writeUInt32LE(GLB.body, GLB.header + GLB.chunk + words + 4);
  out.set(body, GLB.header + GLB.chunk * 2 + words);
  return out;
}

function rolesOf(head: ModelHead): ReadonlyMap<number, string> {
  const roles = new Map<number, string>();
  for (const { primitives } of head.meshes) for (const { attributes, indices, mode = TRIANGLES } of primitives) {
    for (const [name, at] of Object.entries(attributes)) if (head.accessors[at]?.componentType === FLOAT) roles.set(at, name);
    if (indices !== undefined && mode === TRIANGLES) roles.set(indices, INDEX);
  }
  return roles;
}

function squeeze(values: Uint8Array, count: number, stride: number, role: string): Uint8Array {
  if (role === INDEX) return MeshoptEncoder.encodeGltfBuffer(values, count, stride, 'TRIANGLES');
  const way = PARCELS.ways.some((name) => name === role), numbers = new Float32Array(values.buffer, values.byteOffset, values.byteLength / 4);
  return MeshoptEncoder.encodeGltfBuffer(MeshoptEncoder.encodeFilterExp(numbers, count, stride, way ? PARCELS.bits.way : PARCELS.bits.other, way ? 'SharedVector' : 'SharedComponent'), count, stride, 'ATTRIBUTES');
}

async function slimmer(picture: Uint8Array): Promise<Uint8Array | null> {
  const { depth, effort } = PARCELS.picture;
  if ((await sharp(picture).metadata()).depth !== depth) return null;
  const slim = await sharp(picture).webp({ lossless: true, exact: true, effort }).toBuffer();
  return slim.length < picture.length ? slim : null;
}

export async function packModel(file: Uint8Array): Promise<Uint8Array> {
  await MeshoptEncoder.ready;
  const { head, body } = openModel(file);
  if (head.extensionsRequired?.includes(SQUEEZE)) return file;
  const roles = rolesOf(head), views: View[] = [], pieces: Uint8Array[] = [], kept = new Map<number, number>();
  let at = 0, loose = 0;
  const place = (piece: Uint8Array): number => {
    const from = at;
    pieces.push(piece);
    at += aligned(piece.length);
    return from;
  };
  const viewAt = (index: number): View => {
    const view = head.bufferViews[index];
    if (!view) throw new Error(`The model has no buffer view ${index}`);
    return view;
  };
  const keep = (index: number): number => {
    const known = kept.get(index);
    if (known !== undefined) return known;
    const view = viewAt(index), from = view.byteOffset ?? 0;
    kept.set(index, views.push({ ...view, byteOffset: place(body.subarray(from, from + view.byteLength)) }) - 1);
    return views.length - 1;
  };
  const accessors = head.accessors.map((accessor, i): Accessor => {
    const role = roles.get(i);
    if (role === undefined) return { ...accessor, bufferView: keep(accessor.bufferView) };
    const { byteOffset = 0, ...rest } = accessor, { count } = accessor, view = viewAt(accessor.bufferView), stride = (WIDE[accessor.type] ?? 1) * (BYTES[accessor.componentType] ?? 1);
    const values = new Uint8Array(count * stride), step = view.byteStride ?? stride, from = (view.byteOffset ?? 0) + byteOffset;
    for (let row = 0; row < count; row++) values.set(body.subarray(from + row * step, from + row * step + stride), row * stride);
    const squeezed = squeeze(values, count, stride, role);
    const packed: Squeezed = { buffer: 0, byteOffset: place(squeezed), byteLength: squeezed.length, byteStride: stride, count, ...(role === INDEX ? { mode: 'TRIANGLES' } : { mode: 'ATTRIBUTES', filter: 'EXPONENTIAL' }) };
    views.push({ buffer: 1, byteOffset: loose, byteLength: values.length, ...(view.target === undefined ? {} : { target: view.target }), extensions: { [SQUEEZE]: packed } });
    loose += aligned(values.length);
    return { ...rest, bufferView: views.length - 1 };
  });
  const images = [];
  for (const image of head.images ?? []) {
    const { byteOffset = 0, byteLength } = viewAt(image.bufferView), slim = image.mimeType === PARCELS.picture.from ? await slimmer(body.subarray(byteOffset, byteOffset + byteLength)) : null;
    images.push(slim ? { ...image, mimeType: PARCELS.picture.to, bufferView: views.push({ buffer: 0, byteOffset: place(slim), byteLength: slim.length }) - 1 } : { ...image, bufferView: keep(image.bufferView) });
  }
  const out = new Uint8Array(at);
  let to = 0;
  for (const piece of pieces) {
    out.set(piece, to);
    to += aligned(piece.length);
  }
  return closeModel({
    head: {
      ...head, accessors, bufferViews: views, ...(images.length > 0 ? { images } : {}), buffers: [{ byteLength: at }, { byteLength: loose, extensions: { [SQUEEZE]: { fallback: true } } }] as ModelHead['buffers'],
      extensionsUsed: [...head.extensionsUsed ?? [], SQUEEZE], extensionsRequired: [...head.extensionsRequired ?? [], SQUEEZE],
    },
    body: out,
  });
}

export const filesIn = (folder: string): readonly string[] => readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((name) => name.replaceAll('\\', '/'));

const zipped = promisify<Uint8Array, { readonly level: number }, Buffer>(gzip);

export async function packShipped(folder: string, given?: Keep): Promise<{ readonly files: number; readonly before: number; readonly after: number }> {
  const keep = given ?? await keepIn();
  let files = 0, before = 0, after = 0;
  await allOf(filesIn(folder).filter((name) => PARCELS.models.test(name) || PARCELS.data.test(name)), async (name) => {
    const path = join(folder, name), bytes = await readFile(path), parcel = await keep('parcel', name, bytes, async () => zipped(PARCELS.models.test(name) ? await packModel(bytes) : bytes, { level: PARCELS.level }));
    await writeFile(path, parcel);
    files++;
    before += bytes.length;
    after += parcel.length;
  });
  return { files, before, after };
}
