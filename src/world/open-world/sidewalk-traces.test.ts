import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { sidewalkTraces } from './sidewalk-traces.ts';

test('street wear is sparse, repeatable and stays on the finished sidewalk surface', () => {
  const walk = new THREE.PlaneGeometry(4, 1200, 3, 480).rotateX(-Math.PI / 2).translate(0, 0.13, 0);
  const mesh = sidewalkTraces([walk]);
  const centres = mesh.geometry.getAttribute('aTraceCentre');
  const points = mesh.geometry.getAttribute('position');
  const unique = new Set<string>();
  let folds = 0;
  for (let i = 0; i < centres.count; i++) {
    unique.add(`${centres.getX(i)},${centres.getZ(i)}`);
    assert.ok(Math.abs(points.getX(i)) <= 2 && Math.abs(points.getZ(i)) <= 600);
    assert.ok(points.getY(i) >= 0.13 && points.getY(i) <= 0.15);
    if (points.getY(i) - centres.getY(i) > 0.004) folds++;
  }
  assert.ok(unique.size > 70 && unique.size < 180);
  assert.ok(folds > 0 && folds < centres.count / 12);
  assert.deepEqual(sidewalkTraces([walk]).geometry.getAttribute('position').array, points.array);
});
