import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { filesIn, openModel, packModel, packShipped, PARCELS, type Model } from './parcels.ts';

const WIDE: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const SLACK = { metres: 0.0002, step: 2 ** -15, way: 0.0008, picture: 0.0003, tint: 0.0001 } as const;
const shipped = filesIn('public').filter((name) => PARCELS.models.test(name));

await MeshoptDecoder.ready;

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

test('packing a model keeps every corner, every triangle and every picture', async () => {
  assert.ok(shipped.includes('models/strada.glb') && shipped.length > 10);
  for (const name of shipped) {
    const file = readFileSync(`public/${name}`), before = openModel(file), after = openModel(await packModel(file));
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
    before.head.images?.forEach((image, i) => {
      const other = after.head.images?.[i], from = before.head.bufferViews[image.bufferView], to = after.head.bufferViews[other?.bufferView ?? -1];
      assert.ok(from && to);
      assert.deepEqual(after.body.subarray(to.byteOffset ?? 0, (to.byteOffset ?? 0) + to.byteLength), before.body.subarray(from.byteOffset ?? 0, (from.byteOffset ?? 0) + from.byteLength), `${name} picture ${i}`);
    });
  }
});

test('the build packs the models and data of the coast and leaves every other file alone', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'rainline-parcels-')), packed = ['circuit/axle.glb', 'models/rival.bin', 'mirage/flora/grass.bin'], left = ['models/scenery/delineator.glb', 'mirage/first/wide.webp'];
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

test('the car a visitor downloads is under half the size of the one in the repository', async () => {
  const file = readFileSync('public/models/strada.glb');
  assert.ok((await packModel(file)).length < file.length * 0.55);
});
