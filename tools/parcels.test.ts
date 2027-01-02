import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { closeModel, filesIn, openModel, packModel, packShipped, PARCELS, type Model } from './parcels.ts';

const WIDE: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const SLACK = { metres: 0.0002, step: 2 ** -15, way: 0.0008, picture: 0.0003, tint: 0.0001 } as const;
const shipped = filesIn('public').filter((name) => PARCELS.models.test(name));

await MeshoptDecoder.ready;
const packed = new Map(shipped.map((name) => [name, packModel(readFileSync(`public/${name}`))]));

async function packedOf(name: string): Promise<Uint8Array> {
  const file = await packed.get(name);
  assert.ok(file, name);
  return file;
}

function values({ head, body }: Model, index: number): Float64Array {
  const accessor = head.accessors[index], view = head.bufferViews[accessor?.bufferView ?? -1];
  assert.ok(accessor && view);
  const View = accessor.componentType === 5126 ? Float32Array : accessor.componentType === 5125 ? Uint32Array : accessor.componentType === 5123 ? Uint16Array : Uint8Array;
  const wide = WIDE[accessor.type] ?? 1, tight = wide * View.BYTES_PER_ELEMENT, squeezed = view.extensions?.EXT_meshopt_compression, bytes = new Uint8Array(accessor.count * tight);
  if (squeezed) MeshoptDecoder.decodeGltfBuffer(bytes, squeezed.count, squeezed.byteStride, body.subarray(squeezed.byteOffset, squeezed.byteOffset + squeezed.byteLength), squeezed.mode, squeezed.filter);
  else {
    const from = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0), step = view.byteStride ?? tight;
    for (let row = 0; row < accessor.count; row++) bytes.set(body.subarray(from + row * step, from + row * step + tight), row * tight);
  }
  return Float64Array.from(new View(bytes.buffer));
}

const slackOf = (name: string, reach: number): number => (name === 'POSITION' ? Math.max(SLACK.metres, reach * SLACK.step) : name === 'NORMAL' || name === 'TANGENT' ? SLACK.way : name.startsWith('TEXCOORD') ? SLACK.picture * Math.max(1, reach) : SLACK.tint);

function corners(index: ArrayLike<number>, triangle: number): readonly number[] {
  const own = [index[triangle] ?? 0, index[triangle + 1] ?? 0, index[triangle + 2] ?? 0], first = own.indexOf(Math.min(...own));
  return [...own.slice(first), ...own.slice(0, first)];
}

const pixelsOf = (picture: Uint8Array): Promise<Buffer> => sharp(picture).ensureAlpha().toColourspace('srgb').raw().toBuffer();

function pictureOf({ head, body }: Model, index: number): { readonly kind: string | undefined; readonly bytes: Uint8Array } {
  const image = head.images?.[index], view = head.bufferViews[image?.bufferView ?? -1];
  assert.ok(view);
  return { kind: image?.mimeType, bytes: body.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength) };
}

test('packing a model keeps every corner, every triangle and every picture', async () => {
  assert.ok(['models/strada.glb', 'models/craft-kit.glb', 'models/craft-kit-light.glb', 'voyage/kit/voyage-kit.glb', 'voyage/kit/voyage-kit-light.glb', 'mirage/launch/launch.glb'].every((name) => shipped.includes(name)) && shipped.length > 10);
  for (const name of shipped) {
    const file = readFileSync(`public/${name}`), before = openModel(file), after = openModel(await packedOf(name));
    assert.equal(after.head.accessors.length, before.head.accessors.length, name);
    for (const { primitives } of before.head.meshes) for (const { attributes, indices } of primitives) {
      for (const [attribute, at] of Object.entries(attributes)) {
        const was = values(before, at), is = values(after, at), slack = slackOf(attribute, was.reduce((most, value) => Math.max(most, Math.abs(value)), 0));
        assert.equal(is.length, was.length);
        assert.ok(was.every((value, i) => Math.abs(value - (is[i] ?? Infinity)) <= slack), `${name} ${attribute}`);
      }
      if (indices === undefined) continue;
      const was = values(before, indices), is = values(after, indices);
      assert.equal(is.length, was.length);
      for (let i = 0; i < was.length; i += 3) assert.deepEqual(corners(is, i), corners(was, i), name);
    }
    for (const i of (before.head.images ?? []).keys()) {
      const was = pictureOf(before, i), is = pictureOf(after, i), told = `${name} picture ${i}`;
      if (is.kind === was.kind) {
        assert.deepEqual(is.bytes, was.bytes, told);
        continue;
      }
      assert.deepEqual([was.kind, is.kind, (await sharp(was.bytes).metadata()).depth], [PARCELS.picture.from, PARCELS.picture.to, 'uchar'], told);
      assert.ok(is.bytes.length < was.bytes.length, told);
      assert.ok((await pixelsOf(is.bytes)).equals(await pixelsOf(was.bytes)), `${told} changed`);
    }
  }
});

test('the build packs the models and data of the coast and leaves every other file alone', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'rainline-parcels-')), packed = ['circuit/axle.glb', 'voyage/kit/forms.glb', 'mirage/voyage-light.bin', 'models/rival.bin', 'models/craft-lids.bin', 'mirage/flora/grass.bin'], left = ['models/scenery/delineator.glb', 'mirage/first/wide.webp'];
  for (const name of [...packed, ...left]) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    copyFileSync(`public/${name}`, join(folder, name));
  }
  writeFileSync(join(folder, 'index.html'), '<p>');
  const { files, before, after } = await packShipped(folder);
  assert.equal(files, packed.length);
  assert.ok(after < before * 0.6, `${after} of ${before}`);
  for (const name of left) assert.deepEqual(readFileSync(join(folder, name)), readFileSync(`public/${name}`), name);
  assert.deepEqual(gunzipSync(readFileSync(join(folder, 'models/rival.bin'))), readFileSync('public/models/rival.bin'));
  assert.ok(openModel(gunzipSync(readFileSync(join(folder, 'circuit/axle.glb')))).head.extensionsRequired?.includes('EXT_meshopt_compression'));
});

test('a model that is stored packed stays as it is', async () => {
  const file = readFileSync('public/models/cockpit.glb'), packed = await packModel(file);
  assert.deepEqual(await packModel(packed), packed);
});

test('a picture with 16 bits per colour keeps them, one with 8 bits becomes smaller', async () => {
  const flat = sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 40, g: 90, b: 160 } } }), deep = await flat.clone().toColourspace('rgb16').png().toBuffer(), plain = await flat.clone().png({ compressionLevel: 0 }).toBuffer();
  assert.deepEqual([(await sharp(deep).metadata()).depth, (await sharp(plain).metadata()).depth], ['ushort', PARCELS.picture.depth]);
  for (const [picture, kind] of [[deep, PARCELS.picture.from], [plain, PARCELS.picture.to]] as const) {
    const file = closeModel({ head: { accessors: [], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: picture.length }], buffers: [{ byteLength: picture.length }], images: [{ bufferView: 0, mimeType: PARCELS.picture.from }], meshes: [] }, body: picture });
    const packed = pictureOf(openModel(await packModel(file)), 0);
    assert.equal(packed.kind, kind);
    assert.ok((await pixelsOf(packed.bytes)).equals(await pixelsOf(picture)));
  }
});

test('the car a visitor downloads is under half the size of the one in the repository', async () => {
  const file = readFileSync('public/models/strada.glb');
  assert.ok((await packedOf('models/strada.glb')).length < file.length * 0.5);
});

test('every car on the grid is shipped packed', () => {
  const rivals = filesIn('public').filter((file) => file.startsWith('models/rival-') && file.endsWith('.bin'));
  assert.ok(rivals.length > 0);
  for (const file of rivals) assert.ok(PARCELS.data.test(file), file);
});
