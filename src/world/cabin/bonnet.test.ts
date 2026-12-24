import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Bonnet, BONNET, bonnetFragment, bonnetVertex, mirrored } from './bonnet.ts';

test('the bonnet takes the paint of the car and never shines like a mirror under the lacquer', () => {
  const bonnet = new Bonnet();
  bonnet.spray({ colour: 0xff0000, metalness: 0.5, roughness: 0.1 });
  assert.deepEqual(bonnet.uniforms.uPaint.value.toArray(), [1, 0, 0]);
  assert.deepEqual(bonnet.uniforms.uSheen.value.toArray(), [0.5, BONNET.paintRough]);
  bonnet.spray({ colour: 0x00ff00, metalness: 0, roughness: 0.6 });
  assert.deepEqual(bonnet.uniforms.uSheen.value.toArray(), [0, 0.6]);
});

test('only the painted part of the shell has lacquer', () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.physical, vertex = bonnetVertex(vertexShader), fragment = bonnetFragment(fragmentShader);
  assert.match(vertex, /== 4 \? 1\.0 : 0\.0/);
  assert.match(fragment, /material\.clearcoat \*= vFinish\.w;/);
  assert.ok(fragment.indexOf('uniform vec3 uPaint') < fragment.indexOf('void main'));
  assert.throws(() => bonnetFragment('void main() {}'), /no #include/);
});

test('the flange of the lid faces the sky and gives back a calm, warm part of it', () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.physical, vertex = bonnetVertex(vertexShader), fragment = bonnetFragment(fragmentShader), { lid, sky: { warm }, glare, spark } = BONNET;
  assert.ok(vertex.includes(`position.z < ${lid.ahead} && normal.z > ${lid.facing}) vFinish.z = 1.0 + (${lid.top} - position.y) / ${lid.tall};`));
  assert.ok(fragment.indexOf('nonPerturbedNormal = normal;') > fragment.indexOf('#include <normal_fragment_begin>'));
  assert.ok(fragment.indexOf('float lidShade') > fragment.indexOf('#include <lights_fragment_end>'));
  assert.ok(warm[0] === 1 && warm[0] > warm[1] && warm[1] > warm[2] && lid.shade[0] > lid.shade[1] && Math.max(glare, spark) < 1);
  for (const text of [vertex, fragment]) assert.doesNotMatch(text, /NaN|undefined/);
});

test('a street lamp in the lacquer is a bright star, not a flash a hundred times as bright as white', () => {
  const fragment = bonnetFragment(THREE.ShaderLib.physical.fragmentShader), { star, spark } = BONNET;
  assert.ok(star > 6 && star < 30 && star > spark && fragment.includes(`clearcoatSpecularDirect /= 1.0 + clearcoatSpecularDirect.r / ${star}.0;`));
});

test('a blue car mirrors a blue sky, so that cream light never turns it violet, and every other car a warm one', () => {
  const { warm, cool, from } = BONNET.sky, seen = (hex: number): readonly number[] => mirrored(new THREE.Color(hex)), bonnet = new Bonnet();
  for (const hex of [0xfb5200, 0xffa400, 0xd8dde3, 0x7a8594, 0xc8bea4, 0x151920, 0x0b0d11, 0x000000]) assert.deepEqual(seen(hex), [...warm]);
  for (const hex of [0x0c55b6, 0x0052c0, 0x0d737e]) seen(hex).forEach((part, i) => assert.ok(Math.abs(part - (cool[i] ?? 0)) < 0.01));
  assert.ok(cool[0] < cool[1] && cool[1] < cool[2] && cool[2] <= 1 && cool[0] > 0.4 && from[0] < from[1] && from[1] < 1);
  bonnet.spray({ colour: 0x0052c0, metalness: 0.5, roughness: 0.3 });
  assert.deepEqual(bonnet.uniforms.uMirrored.value.toArray(), seen(0x0052c0));
  assert.equal(bonnetFragment(THREE.ShaderLib.physical.fragmentShader).split('adiance.r * uMirrored)').length, 3);
});

test('the lacquer mirrors dark land under a bright sky, whatever the colour of the car', () => {
  const fragment = bonnetFragment(THREE.ShaderLib.physical.fragmentShader), { land, under } = BONNET, line = fragment.indexOf('float lidLine');
  assert.ok(line > fragment.indexOf('#include <lights_fragment_maps>') && line < fragment.indexOf('#include <lights_fragment_end>'));
  assert.ok(fragment.includes('radiance = min(radiance, radiance.r * ') && !fragment.includes('indirectSpecular = min('));
  assert.ok(fragment.includes(`material.specularF90 *= mix(1.0, ${under}, vFinish.w);`) && under > 0 && under < 1);
  assert.ok(land.left > 0 && land.left < 1 && land.soft > 0 && land.soft < land.broad && land.uneven[0] + land.uneven[1] < land.level);
});
