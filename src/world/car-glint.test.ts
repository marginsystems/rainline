import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { COAT } from './car-coat.ts';
import { GLINT, glintCeilingOf, glintShader, softened, softenGlints } from './car-glint.ts';
import { CAR_LOOK } from './car-model.ts';
import { MIRAGE_SKY } from './mirage/sky.ts';

test('a soft ceiling holds the sun back and an open one changes nothing', () => {
  assert.ok(softened(8, 0.8) < 0.8);
  assert.ok(softened(0.05, 0.8) > 0.045);
  assert.ok(Math.abs(softened(8, GLINT.open) - 8) < 1e-3);
});

test('the paint shader softens both the paint and its lacquer', () => {
  const source = glintShader(THREE.ShaderLib.physical.fragmentShader);
  assert.ok(source.includes('reflectedLight.directSpecular /='));
  assert.ok(source.includes('clearcoatSpecularDirect /='));
  assert.throws(() => glintShader('void main(){}'));
});

test('the lacquer of the paint may be sharper than every other part only because its highlights stay capped', () => {
  const { lacquer, coatRoughnessFloor, sunGlint } = CAR_LOOK, brightest = softened(1e6, glintCeilingOf(MIRAGE_SKY.glintCeiling) * sunGlint);
  assert.ok(lacquer.rough >= COAT.mirror && lacquer.rough < coatRoughnessFloor && brightest < 1.1, `${lacquer.rough}, ${brightest}`);
});

test('a softened material keeps its earlier shader changes', () => {
  const material = new THREE.MeshStandardMaterial();
  let earlier = 0;
  material.onBeforeCompile = () => { earlier++; };
  const setGlint = softenGlints([material]);
  const uniforms: Record<string, THREE.IUniform> = {}, shader = { uniforms, vertexShader: '', fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(earlier, 1);
  setGlint(0.4, 3);
  assert.deepEqual([uniforms['uGlintCeiling']?.value, uniforms['uGlintLacquer']?.value], [0.4, 3]);
  setGlint(0.4);
  assert.equal(uniforms['uGlintLacquer']?.value, 1);
  assert.ok(material.customProgramCacheKey().endsWith('|glint'));
});

test('a ceiling of zero or less never reaches the shader', () => {
  assert.equal(glintCeilingOf(null), GLINT.open);
  assert.equal(glintCeilingOf(0.85), 0.85);
  for (const bad of [0, -1]) assert.equal(glintCeilingOf(bad), GLINT.least);
});
