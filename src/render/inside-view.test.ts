import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GTAOShader } from 'three/examples/jsm/shaders/GTAOShader.js';
import { clearNearby, clearsNearby, InsideView } from './inside-view.ts';

test('the ambient occlusion leaves the cabin alone and keeps the road', () => {
  const source = clearNearby(GTAOShader.fragmentShader);
  assert.match(source, /ao = mix\(ao, 1\.0, uInsideView \* \(1\.0 - smoothstep\(1\.30, 2\.30, -viewPos\.z\)\)\);\s*gl_FragColor/);
  assert.throws(() => clearNearby('void main() {}'), /ambient occlusion/);
});

test('one number drives the shader and the drops on the lens', () => {
  const inside = new InsideView(), material = new THREE.ShaderMaterial({ fragmentShader: GTAOShader.fragmentShader });
  clearsNearby(material, inside);
  assert.equal(inside.drops(0.5), 0.5);
  inside.share = 1;
  assert.equal(material.uniforms['uInsideView']?.value, 1);
  assert.equal(inside.drops(0.4), 0);
  assert.equal(inside.rain, 0.4);
});

test('the dark moment between outside and inside dims the exposure and nothing else', () => {
  const inside = new InsideView();
  assert.equal(inside.exposed(1.2), 1.2);
  inside.shade = 1;
  assert.equal(inside.exposed(1.2), 0);
  inside.shade = 0.25;
  assert.ok(Math.abs(inside.exposed(1.2) - 0.9) < 1e-9);
});

test('the camera only loses focus on near things from the seat, and only where the picture blurs at all', () => {
  const inside = new InsideView();
  inside.share = 0.5;
  assert.equal(inside.focus, 0);
  inside.blurs = true;
  assert.equal(inside.focus, 0.5);
  inside.share = 0;
  assert.equal(inside.focus, 0);
});
