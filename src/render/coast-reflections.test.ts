import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { vehicleReflections } from './coast-reflections.ts';

test('every finish that mirrors the road fades between two reflections and is not rebuilt when the next one arrives', () => {
  const finishes = [0.7, 1].map((strength) => ({ material: new THREE.MeshStandardMaterial(), strength })), probe = new THREE.CubeTexture();
  const reflections = vehicleReflections(null, finishes);
  assert.ok(finishes.every(({ material }) => material.customProgramCacheKey().endsWith('|probe-fade')));
  reflections.setReflectionProbe(probe);
  const versions = finishes.map(({ material }) => material.version);
  reflections.setReflectionProbe(probe);
  assert.deepEqual(finishes.map(({ material }) => material.version), versions);
  assert.ok(finishes.every(({ material, strength }) => material.envMap === probe && material.envMapIntensity === strength));
});
