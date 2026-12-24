import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { keepOut, letIn, ownMask } from './layer-hold.ts';

test('a part that two hands keep out of the picture comes back in its own layers when the second lets go', () => {
  const part = new THREE.Mesh();
  part.layers.set(3);
  keepOut(part);
  keepOut(part);
  assert.deepEqual([part.layers.mask, ownMask(part)], [0, 8]);
  letIn(part);
  assert.equal(part.layers.mask, 0);
  letIn(part);
  assert.deepEqual([part.layers.mask, ownMask(part)], [8, 8]);
});

test('letting go of a part nobody holds changes nothing', () => {
  const part = new THREE.Mesh();
  letIn(part);
  assert.equal(part.layers.mask, 1);
});
