import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createSpan, rowsBetween, SPAN, spanMesh } from './span.ts';

const rows = [900, 940, 1000, 1080].map((station) => ({ station, matrix: new THREE.Matrix4().makeTranslation(station, 0, 0) }));

test('a span shows what is ahead and a little behind', () => {
  assert.deepEqual(rowsBetween(rows, 1000, [0, 60]), [2]);
  assert.deepEqual(rowsBetween(rows, 1000 - SPAN.behind, [0, 60]), [2]);
  assert.deepEqual(rowsBetween(rows, 940, [40, 200]), [2, 3]);
});

test('each level draws its own rows', () => {
  const near = spanMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), rows.length), far = spanMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), rows.length);
  createSpan(rows, [{ reach: [0, 50], meshes: [near] }, { reach: [50, 400], meshes: [far] }])(930);
  assert.equal(near.count, 1);
  assert.equal(far.count, 2);
});
