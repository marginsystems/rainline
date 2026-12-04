import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { TRAFFIC_FINISH, tuneTrafficMaterial } from './traffic-materials.ts';

test('traffic clearcoat keeps the ambulance livery and lets plain cars use their own colours', () => {
  const livery = new THREE.Texture();
  const ambulance = new THREE.MeshPhysicalMaterial({ name: TRAFFIC_FINISH.body, map: livery, clearcoat: 0.62, clearcoatRoughness: 0.04 });
  const sedan = new THREE.MeshPhysicalMaterial({ name: TRAFFIC_FINISH.body, color: 0x470b0b });

  assert.equal(tuneTrafficMaterial(ambulance).painted, false);
  assert.equal(ambulance.map, livery);
  assert.ok(ambulance.clearcoat >= 0.62);
  assert.ok(ambulance.clearcoatRoughness > 0.04);
  assert.equal(tuneTrafficMaterial(sedan).painted, true);
  assert.equal(sedan.color.getHex(), 0xffffff);
});

test('traffic glazing keeps the lens atlas and masks cabin interiors', () => {
  const atlas = new THREE.Texture();
  const glass = new THREE.MeshPhysicalMaterial({ name: TRAFFIC_FINISH.glass, map: atlas, transmission: 0.9 });

  assert.ok(tuneTrafficMaterial(glass).strength > 0);
  assert.equal(glass.map, atlas);
  assert.equal(glass.transparent, false);
  assert.equal(glass.opacity, 1);
  assert.equal(glass.depthWrite, true);
  assert.equal(glass.transmission, 0);
});

test('traffic lamp emission preserves the texture pattern of the lenses', () => {
  const lenses = new THREE.Texture();
  const lamps = new THREE.MeshStandardMaterial({ name: TRAFFIC_FINISH.lamps, map: lenses });

  tuneTrafficMaterial(lamps);
  assert.equal(lamps.emissiveMap, lenses);
  assert.ok(lamps.emissiveIntensity > 0);
});
