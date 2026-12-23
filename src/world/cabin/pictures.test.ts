import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { cabinPicture, cabinPictures, CABIN_PICTURES } from './pictures.ts';

test('every picture of the cabin is a file of the game', () => {
  for (const name of CABIN_PICTURES.names) assert.ok(existsSync(`public/${cabinPicture(name)}`), name);
});

test('only the colour of the gloves is read as a colour', async () => {
  const asked: string[] = [], pictures = cabinPictures((_texture, url) => {
    asked.push(url);
    return { loaded: Promise.resolve(), sent: Promise.resolve() };
  });
  await pictures.loaded;
  assert.deepEqual(asked, CABIN_PICTURES.names.map(cabinPicture));
  for (const name of CABIN_PICTURES.names) {
    const { colorSpace, flipY } = pictures.of[name];
    assert.equal(colorSpace, name === 'glove-colour' ? THREE.SRGBColorSpace : THREE.NoColorSpace, name);
    assert.equal(flipY, false);
  }
});

test('a picture that does not arrive is told to the caller', async () => {
  const pictures = cabinPictures((_texture, url) => ({ loaded: url.includes('orm') ? Promise.reject(new Error('gone')) : Promise.resolve(), sent: Promise.resolve() }));
  await assert.rejects(pictures.loaded, /gone/);
});
