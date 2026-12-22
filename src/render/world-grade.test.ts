import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { blendLooks, gradeWorldOutput, PLAIN_LOOK, setWorldLook, WORLD_GRADE_GLSL, type GradeLook } from './world-grade.ts';

const WARM: GradeLook = { shadows: [0.8, 1, 1.2], lights: [1.1, 1, 0.9], contrast: 1.2, saturation: 1.3, vibrance: 0.4 };

test('a blend starts at one look, ends at the other and passes half way', () => {
  assert.equal(blendLooks(PLAIN_LOOK, WARM, 0), PLAIN_LOOK);
  assert.equal(blendLooks(PLAIN_LOOK, WARM, 1), WARM);
  const half = blendLooks(PLAIN_LOOK, WARM, 0.5);
  assert.ok(Math.abs(half.shadows[0] - 0.9) < 1e-9);
  assert.ok(Math.abs(half.contrast - 1.1) < 1e-9);
  assert.ok(Math.abs(half.vibrance - 0.2) < 1e-9);
});

test('the grade replaces the ACES branch of the output pass and only shows with a look', () => {
  const { material } = new OutputPass();
  gradeWorldOutput(material);
  assert.ok(material.fragmentShader.includes('worldGrade( gl_FragColor.rgb )'));
  assert.ok(material.fragmentShader.includes(WORLD_GRADE_GLSL));
  assert.equal(material.uniforms['uLookGraded']?.value, 0);
  setWorldLook(material, WARM);
  assert.equal(material.uniforms['uLookGraded']?.value, 1);
  assert.deepEqual(material.uniforms['uLookShape']?.value, [1.2, 1.3, 0.4]);
  setWorldLook(material, null);
  assert.equal(material.uniforms['uLookGraded']?.value, 0);
});

test('a changed output shader fails loudly', () => {
  assert.throws(() => gradeWorldOutput(new THREE.ShaderMaterial({ fragmentShader: 'void main(){}' })), /anchor/);
});
