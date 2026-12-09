import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { OCEAN, oceanSurface, oceanWash, shoreSamples } from './ocean.ts';

test('the Coast Highway keeps its existing sea and wash materials', () => {
  const ocean = oceanSurface(100, -0.5);
  const wash = oceanWash(new THREE.BufferGeometry());
  assert.ok(ocean.material instanceof THREE.MeshStandardMaterial);
  assert.equal(ocean.material.color.getHex(), OCEAN.offshoreColour);
  assert.equal(ocean.material.metalness, OCEAN.waterMetalness);
  assert.ok(wash.material instanceof THREE.MeshStandardMaterial);
  assert.equal(wash.material.color.getHex(), OCEAN.washColour);
});

test('Malibu alone adds a dielectric sea and a shoreline lookup in world coordinates', () => {
  const shore = { minX: -100, maxX: 100, at: (x: number) => 640 - (100 - Math.abs(x)) / 2 };
  assert.deepEqual([...shoreSamples(shore, 3)], [640, 590, 640]);
  const ocean = oceanSurface(100, -0.5, 0, shore);
  assert.ok(ocean.material instanceof THREE.MeshPhysicalMaterial);
  assert.equal(ocean.material.ior, OCEAN.pacific.indexOfRefraction);
  assert.equal(ocean.material.metalness, 0);
});
