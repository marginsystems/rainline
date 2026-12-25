import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MOST_INKS, MOST_MARKS, type RigName } from './rig-dress.ts';
import { dressRig, RIG_SKIN, rigFragment, rigMaterial, rigUniforms, rigVertex, type RigCoat } from './rig-skin.ts';
import { createMirageUniforms, finish } from './mirage/finish.ts';

const COATS: readonly RigCoat[] = ['paint', 'fitted', 'glass'];
const NAMES: readonly RigName[] = ['truck', 'van', 'bus'];
const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;

test('three shaders dress every part, and a shader that lost its hooks is refused', () => {
  const drawn = COATS.map((coat) => rigFragment(fragmentShader, coat));
  assert.equal(new Set(drawn).size, COATS.length);
  for (const text of [...drawn, ...COATS.map((coat) => rigVertex(vertexShader, coat))]) assert.doesNotMatch(text, /NaN|undefined|Infinity/);
  assert.throws(() => rigFragment('#include <common>', 'paint'));
  assert.throws(() => rigVertex('void main(){}', 'paint'));
});

test('van, truck and bus share the shaders, whatever the part', () => {
  const keys = NAMES.flatMap((name) => (['trim', 'tyre', 'inside', 'lamp', 'front'] as const).map((role) => dressRig(rigMaterial('fitted', name), 'fitted', rigUniforms(name, true), role).customProgramCacheKey()));
  assert.equal(new Set(keys).size, 1);
  assert.equal(new Set(COATS.map((coat) => dressRig(rigMaterial(coat, coat), coat, rigUniforms('van', true)).customProgramCacheKey())).size, COATS.length);
});

test('fitted parts always have the same maps, so they always have the same program', () => {
  const bare = rigMaterial('fitted', 'bare'), map = new THREE.Texture(), mapped = rigMaterial('fitted', 'mapped', new THREE.MeshStandardMaterial({ map }));
  assert.equal(mapped.map, map);
  for (const material of [bare, mapped]) assert.ok(material.map && material.roughnessMap && material.metalnessMap && material.vertexColors && material.side === THREE.DoubleSide);
});

test('only glass is seen through', () => {
  for (const coat of COATS) assert.equal(rigMaterial(coat, coat).transparent, coat === 'glass');
});

test('each vehicle tells the shader its kind, its marks and its plates', () => {
  for (const name of NAMES) {
    const uniforms = rigUniforms(name, true);
    assert.equal(uniforms.uRig.value.x, RIG_SKIN.rigs[name]);
    assert.equal(uniforms.uRig.value.z, 1);
    assert.equal(uniforms.uMark.value.length, MOST_MARKS);
    assert.equal(uniforms.uInk.value.length, MOST_INKS);
    assert.equal(uniforms.uPlateAt.value.length, 2);
    assert.equal(uniforms.uWheel.value.length, 2);
    assert.ok(uniforms.uHubs.value.y > 0 && uniforms.uHubs.value.z < 0);
  }
  assert.equal(rigUniforms('van', false).uRig.value.z, 0);
});

test('a parked van keeps the finish of the coast under its own', () => {
  const shared = createMirageUniforms(), uniforms = rigUniforms('van', false), shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, THREE.IUniform> };
  const material = dressRig(finish(rigMaterial('paint', 'paint'), shared, 'parked', { world: 'night', fragment: 'totalEmissiveRadiance += vec3(0.01);' }), 'paint', uniforms);
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms['uTurn'], shared.uTurn);
  assert.equal(shader.uniforms['uRig'], uniforms.uRig);
  assert.ok(shader.fragmentShader.indexOf('totalEmissiveRadiance += vec3(0.01);') > shader.fragmentShader.indexOf('diffuseColor.rgb = base;'));
});
