import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { skyMix, snapShare } from './sky-environment.ts';

test('the blended sky light only rebuilds in whole steps', () => {
  assert.equal(snapShare(0.04, 0.1), 0);
  assert.ok(Math.abs(snapShare(0.47, 0.1) - 0.5) < 1e-9);
  assert.equal(snapShare(0.97, 0.1), 1);
});

test('the blended sky light share stays between the two photos', () => {
  assert.equal(snapShare(-0.3, 0.1), 0);
  assert.equal(snapShare(1.4, 0.1), 1);
});

test('a mixed sky draws every face of every blur level once, and only when the mix changes', () => {
  const drawn: (readonly [number, number, number])[] = [], like = new THREE.CubeTexture(), day = new THREE.CubeTexture(), night = new THREE.CubeTexture();
  Object.assign(like, { mipmaps: [256, 128, 64, 32, 16].map((width) => ({ width, height: width })) });
  let face = 0, level = 0, target: THREE.WebGLRenderTarget | null = null;
  const renderer = {
    coordinateSystem: THREE.WebGLCoordinateSystem, xr: { enabled: false }, isWebGLRenderer: true, autoClear: true, state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null, side = 0, deep = 0) => { target = next; face = side; level = deep; },
    render: () => { drawn.push([face, level, target?.viewport.z ?? 0]); },
  } as unknown as THREE.WebGLRenderer;
  const mixed = skyMix(renderer, like);
  mixed.show(day, night, 0.25);
  assert.equal(drawn.length, 30);
  assert.deepEqual(drawn.map(([, deep, size]) => size === 256 >> deep), drawn.map(() => true));
  assert.equal(new Set(drawn.map(([side, deep]) => side + deep * 6)).size, 30);
  mixed.show(day, night, 0.25);
  assert.equal(drawn.length, 30);
  mixed.show(day, night, 0.3);
  assert.equal(drawn.length, 60);
  assert.ok(mixed.texture.isPMREMTexture);
});
