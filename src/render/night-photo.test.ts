import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { warmLime, warmNightPhoto } from './night-photo.ts';

test('a lime lamp turns amber and stays as bright', () => {
  const [red, green, blue] = warmLime(9, 10, 1), brightness = (r: number, g: number, b: number): number => r * 0.2126 + g * 0.7152 + b * 0.0722;
  assert.ok(Math.abs(brightness(red, green, blue) - brightness(9, 10, 1)) < 1e-9);
  assert.ok(green < red * 0.7, String(green));
  assert.ok(blue < green, String(blue));
});

test('white, blue and amber lamps keep their colour', () => {
  const lamps: readonly (readonly [number, number, number])[] = [[5, 5, 5], [2, 3, 6], [10, 5.5, 1.5], [0, 0, 0]];
  for (const [red, green, blue] of lamps) assert.deepEqual([...warmLime(red, green, blue)], [red, green, blue]);
});

test('the photo is warmed in place', () => {
  const half = THREE.DataUtils.toHalfFloat, data = Uint16Array.from([8, 8, 0.5, 1, 4, 4, 4, 1].map(half));
  warmNightPhoto(new THREE.DataTexture(data, 2, 1, THREE.RGBAFormat, THREE.HalfFloatType));
  assert.ok(THREE.DataUtils.fromHalfFloat(data[1] ?? 0) < THREE.DataUtils.fromHalfFloat(data[0] ?? 0) * 0.7);
  assert.equal(THREE.DataUtils.fromHalfFloat(data[5] ?? 0), 4);
});
