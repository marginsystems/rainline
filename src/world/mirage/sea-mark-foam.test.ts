import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { buildMarkFoam, foamGeometry, MARK_FOAM, MARK_FOAM_SHADERS } from './sea-mark-foam.ts';

const floats = [{ x: 10, z: -4, half: 1.2, key: 0.3 }, { x: 60, z: 30, half: 0.36, key: 0.8 }];

test('every float has a patch of foam of its own, and all of them are drawn at once', () => {
  const geometry = foamGeometry(floats), own = geometry.getAttribute('_float'), sphere = geometry.boundingSphere;
  assert.equal(geometry.instanceCount, 2);
  assert.deepEqual([own.getX(1), own.getY(1)], [60, 30]);
  assert.ok(sphere);
  for (const { x, z, half } of floats) assert.ok(sphere.center.distanceTo(new THREE.Vector3(x, SEA_LEVEL, z)) + half * MARK_FOAM.room.behind < sphere.radius + 0.001);
});

test('the foam streams one way, starts under the hull and stays out of the mirror', () => {
  let loads = 0;
  const { mesh, update } = buildMarkFoam(floats, { uTime: { value: 0 } }, { foam: new THREE.Texture(), load: async () => { loads++; } });
  update(0.25);
  update(0.5);
  assert.equal(loads, 1);
  assert.equal(mesh.layers.mask, 1 << UNREFLECTED_LAYER);
  assert.ok(mesh.material instanceof THREE.ShaderMaterial && mesh.material.uniforms['uDaylight']?.value === 0.5);
  assert.ok(Math.abs(Math.hypot(...MARK_FOAM.stream) - 1) < 0.001 && MARK_FOAM.collar.inside > 0 && MARK_FOAM.lift > 0);
  for (const text of MARK_FOAM_SHADERS) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});
