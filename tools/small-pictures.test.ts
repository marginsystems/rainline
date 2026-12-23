import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { closeModel, openModel } from './parcels.ts';
import { halve, SHRINK, shrinkModel, shrinkPicture, shrinkShipped } from './small-pictures.ts';

test('four pixels become one, colours by the light they give and data by its plain mean', () => {
  const four = Uint8Array.from([0, 0, 0, 0, 255, 100, 0, 255, 0, 0, 0, 0, 255, 100, 0, 255]);
  assert.deepEqual([...halve(four, 2, 2, 4, false)], [128, 50, 0, 128]);
  assert.deepEqual([...halve(four, 2, 2, 4, true)], [188, 71, 0, 128]);
  assert.deepEqual([...halve(Uint8Array.from([10, 20, 30, 40, 1, 2, 3, 4]), 4, 2, 1, false)], [8, 19]);
});

test('a big picture halves, keeps its colour under see-through pixels, and a small one stays as it is', async () => {
  const file = readFileSync('public/mirage/flora/leaf-colour.webp'), small = await shrinkPicture(file, 'mirage/flora/leaf-colour.webp'), before = await sharp(file).metadata(), after = await sharp(small).metadata();
  assert.deepEqual([after.width, after.height, after.format, after.hasAlpha], [before.width / 2, before.height / 2, 'webp', true]);
  assert.ok(small.length < file.length * 0.5);
  const mean = async (bytes: Uint8Array): Promise<number[]> => (await sharp(bytes).removeAlpha().stats()).channels.map((channel) => channel.mean);
  const was = await mean(file), is = await mean(small);
  was.forEach((value, i) => assert.ok(Math.abs(value - (is[i] ?? 0)) < 6, `${was} ${is}`));
  const tiny = readFileSync('public/textures/brick_diff.jpg');
  assert.equal(await shrinkPicture(tiny, 'textures/brick_diff.jpg'), tiny);
});

test('a model keeps its shapes and gets pictures of half the width', async () => {
  const file = readFileSync('public/models/traffic/sedan.glb'), before = openModel(file), after = openModel(await shrinkModel(file, 'models/traffic/sedan.glb'));
  assert.deepEqual(after.head.accessors, before.head.accessors);
  const pictures = new Set(before.head.images?.map(({ bufferView }) => bufferView));
  assert.ok(pictures.size > 0);
  for (const [i, view] of before.head.bufferViews.entries()) {
    const other = after.head.bufferViews[i], own = before.body.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), bytes = after.body.subarray(other?.byteOffset ?? 0, (other?.byteOffset ?? 0) + (other?.byteLength ?? 0));
    if (!pictures.has(i)) assert.deepEqual(bytes, own);
    else assert.equal((await sharp(bytes).metadata()).width, (await sharp(own).metadata()).width / 2);
  }
});

test('inside a model the material says which pictures are colours', async () => {
  const wide = SHRINK.from.model, stripes = new Uint8Array(wide * wide * 3).map((_, i) => (Math.floor(i / 3) % 2 === 0 ? 0 : 255));
  const picture = await sharp(stripes, { raw: { width: wide, height: wide, channels: 3 } }).png().toBuffer(), room = Math.ceil(picture.length / 4) * 4, count = 5;
  const file = closeModel({
    head: {
      accessors: [], meshes: [], buffers: [{ byteLength: room * count }], bufferViews: Array.from({ length: count }, (_, i) => ({ buffer: 0, byteOffset: room * i, byteLength: picture.length })),
      images: Array.from({ length: count }, (_, i) => ({ bufferView: count - 1 - i })), textures: Array.from({ length: count }, (_, i) => ({ source: i })),
      materials: [
        { pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 } }, normalTexture: { index: 2 }, emissiveTexture: { index: 3 } },
        { extensions: { KHR_materials_specular: { specularColorTexture: { index: 4 } } } },
      ],
    },
    body: Buffer.concat(Array.from({ length: count }, () => Buffer.concat([picture, Buffer.alloc(room - picture.length)]))),
  });
  const { head, body } = openModel(await shrinkModel(file, 'models/striped.glb'));
  const shades = await Promise.all(Array.from({ length: count }, async (_, i) => {
    const view = head.bufferViews[head.images?.[i]?.bufferView ?? 0], from = view?.byteOffset ?? 0;
    return (await sharp(body.subarray(from, from + (view?.byteLength ?? 0))).raw().toBuffer())[0];
  }));
  assert.deepEqual(shades, [188, 128, 128, 188, 188]);
});

test('the build writes the small copies beside the full ones and touches nothing else', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'rainline-small-')), taken = ['mirage/poles/pole-colour.webp', 'models/traffic/bus.glb'], left = ['mirage/first/upright.webp', 'mirage/flora/grass.bin'];
  for (const name of [...taken, ...left]) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    copyFileSync(`public/${name}`, join(folder, name));
  }
  const { files, before, after } = await shrinkShipped(folder);
  assert.equal(files, taken.length);
  assert.ok(after < before);
  for (const name of [...taken, ...left]) assert.deepEqual(readFileSync(join(folder, name)), readFileSync(`public/${name}`), name);
  for (const name of taken) assert.ok(existsSync(join(folder, 'small', name)), name);
  for (const name of left) assert.ok(!existsSync(join(folder, 'small', name)), name);
});
