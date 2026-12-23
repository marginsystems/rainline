import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Bonnet, BONNET, bonnetFragment, bonnetVertex } from './bonnet.ts';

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
