import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createSeaTextures, SEA_TEXTURES, seaTextures } from './sea-textures.ts';

test('the pictures of the sea are asked for once, repeat without an edge and carry plain numbers', async () => {
  const asked: string[] = [], textures = createSeaTextures((_, url) => {
    asked.push(url);
    return { loaded: Promise.resolve(), sent: Promise.resolve() };
  });
  assert.deepEqual(asked, []);
  await Promise.all([textures.load(), textures.load()]);
  assert.deepEqual(asked, Object.values(SEA_TEXTURES.pictures));
  for (const texture of [textures.foam, textures.spray]) {
    assert.deepEqual([texture.wrapS, texture.wrapT, texture.colorSpace, texture.flipY], [THREE.RepeatWrapping, THREE.RepeatWrapping, THREE.NoColorSpace, false]);
  }
});

test('the wake and the buoys share one set of pictures', () => {
  assert.equal(seaTextures(), seaTextures());
});
