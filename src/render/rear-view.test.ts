import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mirrorCoordinates, mirrorPanes, REAR_VIEW, RearView } from './rear-view.ts';
import { MIRROR_LAYER, REFLECTED_LAYER } from './reflection.ts';

const quad = (x: number, y: number, wide: number, tall: number): number[] => [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [x + a * wide / 2, y + b * tall / 2, 0]));
const mirrors = new THREE.Float32BufferAttribute([...quad(-0.8, 0.9, 0.155, 0.083), ...quad(0.1, 1.2, 0.21, 0.048), ...quad(0.8, 0.9, 0.155, 0.083)], 3);

test('the three mirrors are told apart', () => {
  assert.equal(mirrorPanes(mirrors).length, 3);
});

test('each mirror shows its own part of the view, left on the left', () => {
  const uv = mirrorCoordinates(mirrors), centre = (first: number): number => (uv.getX(first) + uv.getX(first + 1) + uv.getX(first + 2) + uv.getX(first + 3)) / 4;
  assert.ok(centre(0) > centre(4) && centre(4) > centre(8));
  assert.ok(Math.abs(centre(4) - 0.5) < 1e-6);
  assert.ok(uv.getX(4) > uv.getX(6));
  for (let i = 0; i < uv.count; i++) assert.ok(uv.getX(i) > 0 && uv.getX(i) < 1 && uv.getY(i) > 0 && uv.getY(i) < 1);
});

test('the image is not stretched in the glass', () => {
  const uv = mirrorCoordinates(mirrors), wide = Math.abs(uv.getX(6) - uv.getX(4)) * REAR_VIEW.aspect, tall = Math.abs(uv.getY(5) - uv.getY(4));
  assert.ok(Math.abs(wide / tall - 0.21 / 0.048) < 1e-3);
});

test('the rear camera never draws the mirrors that show its picture', () => {
  const { camera } = new RearView();
  assert.ok(camera.layers.isEnabled(REFLECTED_LAYER));
  assert.ok(!camera.layers.isEnabled(MIRROR_LAYER));
});
