import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CLEAN_CUBE, CLEAN_FRAGMENT, createCleanCube } from './clean-cube.ts';
import { finiteRgb } from './lens-pass.ts';

const SIZE = 128, SIDES = 6;

test('a look around the car is copied side by side into a picture of the same size, and always into the same one', () => {
  const drawn: (readonly [number, number])[] = [], from = new THREE.CubeTexture();
  let side = 0, target: THREE.WebGLRenderTarget | null = null;
  const renderer = {
    coordinateSystem: THREE.WebGLCoordinateSystem, xr: { enabled: false }, isWebGLRenderer: true, autoClear: true, state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null, face = 0) => { target = next; side = face; },
    render: () => { drawn.push([side, target?.width ?? 0]); },
  } as unknown as THREE.WebGLRenderer;
  const cube = createCleanCube(SIZE), washed = cube.wash(renderer, from);
  assert.deepEqual(drawn, Array.from({ length: SIDES }, (_, k) => [k, SIZE]));
  assert.equal(cube.wash(renderer, from), washed);
  assert.equal(washed.type, THREE.HalfFloatType);
  assert.ok(washed.isRenderTargetTexture);
  cube.release();
  assert.equal(cube.wash(renderer, from), washed);
  assert.equal(drawn.length, SIDES * 3);
});

test('a glint too bright to store never reaches the blur, which would spread it as black over the paint', () => {
  assert.ok(CLEAN_FRAGMENT.includes(finiteRgb('seen', CLEAN_CUBE.brightest)));
  assert.ok(CLEAN_CUBE.brightest > 40 && CLEAN_CUBE.brightest < THREE.DataUtils.fromHalfFloat(0x7bff));
  assert.ok(!CLEAN_FRAGMENT.includes('isnan') && !CLEAN_FRAGMENT.includes('isinf'));
});
