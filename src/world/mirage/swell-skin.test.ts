import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SWELL } from '../../../sim/mirage/swell.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { slabBody, slabSkin, SWELL_LOOK } from './swell-skin.ts';
import { SWELL_DECK } from './swell-plan.ts';

test('the curl is calm grey concrete, neither cream nor brown', () => {
  const { albedo } = SWELL_LOOK, most = Math.max(...albedo);
  assert.ok(most / Math.min(...albedo) < 1.15 && most < 0.16 && most > 0.1);
  const material = slabSkin(BAKE_WORLD.shared), { fragmentShader, vertexShader } = THREE.ShaderLib.standard, source = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader, fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [source, null]);
  assert.ok(!/NaN|undefined|Infinity/.test(source.vertexShader + source.fragmentShader));
});

test('its joints reach over the gap in the model, stay narrow and are not pitch black', () => {
  const { joint } = SWELL_LOOK, { gap } = SWELL_DECK;
  assert.ok(joint.along > gap.along && joint.along < 0.04 && joint.across > gap.across && joint.across < 0.02);
  assert.ok(Math.min(...joint.tone) > 0.04 && joint.dark < 0.8);
});

test('paint, kerb, dust and rubber lie on the curl', () => {
  const { kerb, dust, skids, groove } = SWELL_LOOK;
  assert.ok(kerb.to < SWELL.outer && dust.from[1] < kerb.from && groove.lateral > SWELL.hinge);
  for (const { lateral, metres } of skids.sets) assert.ok(lateral > SWELL.hinge && lateral < kerb.from && metres > 40);
  assert.ok(slabBody().includes('swellKerb'));
});
