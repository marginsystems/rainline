import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { partUploads } from './part-uploads.ts';

const made = (): THREE.BufferAttribute[] => [new THREE.BufferAttribute(new Float32Array(36), 3), new THREE.BufferAttribute(new Float32Array(24), 2)];
const drawn = (attributes: readonly THREE.BufferAttribute[]): void => { for (const attribute of attributes) attribute.clearUpdateRanges(); };

test('a part that moved while nobody drew it still waits when the next part moves', () => {
  const attributes = made(), uploads = partUploads(attributes);
  uploads.moved(0, 4);
  uploads.moved(8, 4);
  assert.deepEqual(attributes.map(({ updateRanges }) => updateRanges), [
    [{ start: 0, count: 12 }, { start: 24, count: 12 }],
    [{ start: 0, count: 8 }, { start: 16, count: 8 }],
  ]);
});

test('a part that keeps moving out of sight waits only once, and is asked for again after a drawing', () => {
  const attributes = made(), uploads = partUploads(attributes);
  for (let i = 0; i < 100; i++) uploads.moved(4, 4);
  assert.deepEqual(attributes.map(({ updateRanges }) => updateRanges.length), [1, 1]);
  drawn(attributes);
  uploads.moved(4, 4);
  assert.deepEqual(attributes[0]?.updateRanges, [{ start: 12, count: 12 }]);
});
