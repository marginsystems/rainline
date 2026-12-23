import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ImageLoader, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { loadVisibleSkyPhoto, SKY_PHOTO } from './sky-photo.ts';

test('visible panoramas keep the orientation of the Radiance lighting maps', async (context) => {
  const header = new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 1\n');
  const bytes = Uint8Array.from([...header, 128, 128, 128, 128]);
  const radiance = new HDRLoader().parse(bytes.buffer);
  const image = { width: 1, height: 1 };
  context.mock.method(ImageLoader.prototype, 'loadAsync', async () => image);
  const backdrop = await loadVisibleSkyPhoto(SKY_PHOTO.overcast);
  assert.ok(backdrop);
  assert.equal(radiance.flipY, true);
  assert.equal(backdrop.flipY, radiance.flipY);
  assert.equal(backdrop.minFilter, LinearMipmapLinearFilter);
  assert.equal(backdrop.wrapS, RepeatWrapping);
  assert.equal(backdrop.image, image);
  assert.equal(backdrop.version, 1);
});
