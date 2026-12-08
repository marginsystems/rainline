import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { COASTAL_AIR, CoastalAir, coastalSunStrength } from './coastal-air.ts';
import { QUALITY_TIERS } from './quality.ts';
import { ambientOcclusion } from './quality/ambient-occlusion.ts';
import { shadowMapSize } from './quality/shadow-map-size.ts';
import { coastalAirSteps } from './quality/coastal-air-steps.ts';

test('coastal sunlight clears smoothly at the horizon, midday and under storm cover', () => {
  assert.equal(coastalSunStrength(-0.01, 0.25, 0), 0);
  assert.equal(coastalSunStrength(0.8, 0.25, 0), 0);
  assert.equal(coastalSunStrength(0.2, 0.95, 0), 0);
  assert.equal(coastalSunStrength(0.21, 0.4, 1), 0);
  assert.ok(coastalSunStrength(0.21, 0.4, 0) > coastalSunStrength(0.04, 0.4, 0));
});

test('only tiers with depth and shadows sample the air and a venue switch releases the old shadow', () => {
  for (const tier of QUALITY_TIERS) {
    assert.ok(coastalAirSteps(tier) <= COASTAL_AIR.samples);
    if (!ambientOcclusion(tier) || !shadowMapSize(tier)) assert.equal(coastalAirSteps(tier), 0);
  }
  const camera = new THREE.PerspectiveCamera(), light = new THREE.DirectionalLight(), air = new CoastalAir();
  const sun = { light, direction: new THREE.Vector3(1, 0.23, 0).normalize(), strength: 0.8 };
  light.castShadow = true;
  air.update(camera, sun, 5);
  assert.equal(air.uniforms.uAirSteps.value, 0);
  light.shadow.map = new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4) });
  air.update(camera, sun, 5);
  assert.equal(air.uniforms.uAirSteps.value, 5);
  assert.equal(air.uniforms.uAirLight.value, light.shadow.matrix);
  assert.equal(air.uniforms.uAirShadow.value, light.shadow.map.depthTexture);
  air.update(camera, undefined, 5);
  assert.equal(air.uniforms.uAirSteps.value, 0);
  assert.equal(air.uniforms.uAirShadow.value, air.clearShadow);
  light.shadow.map.dispose();
});
