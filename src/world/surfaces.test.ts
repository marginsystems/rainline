import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { surfaceUrl, tiledTexture } from './surfaces.ts';

test('compressed road scans match JPEG UV orientation, full mip chains and PBR channel transfer', () => {
  const header = { width: 20, height: 24, levels: 40, dfd: 48, keyValues: 56 };
  for (const surface of ['asphalt', 'concrete'] as const) {
    for (const channel of ['diff', 'nor_gl', 'rough'] as const) {
      const url = surfaceUrl(surface, channel).replace(/\.jpg$/, '.ktx2');
      const data = readFileSync('public/' + url);
      assert.equal(data.readUInt32LE(header.width), 1024);
      assert.equal(data.readUInt32LE(header.height), 1024);
      assert.equal(data.readUInt32LE(header.levels), 11);
      const transferFunction = data.readUInt8(data.readUInt32LE(header.dfd) + 14);
      assert.equal(transferFunction, channel === 'diff' ? 2 : 1);
      const keys = data.subarray(data.readUInt32LE(header.keyValues), data.readUInt32LE(header.keyValues) + data.readUInt32LE(header.keyValues + 4));
      assert.ok(keys.includes(Buffer.from('KTXorientation\0ru\0')), url);
    }
  }
});

test('shared surface textures keep the source version unchanged when reused after upload', (context) => {
  context.mock.method(THREE.ImageLoader.prototype, 'loadAsync', async () => ({ width: 8, height: 8 }));
  const first = tiledTexture('textures/stucco_diff.jpg', true, 1, 1);
  first.needsUpdate = true;
  const sourceVersion = first.source.version, version = first.version;
  const second = tiledTexture('textures/stucco_diff.jpg', true, 4, 4);
  assert.equal(second.source, first.source);
  assert.equal(second.version, version);
  assert.equal(second.source.version, sourceVersion);
});
