import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { blendLooks, gradeWorldOutput, PLAIN_LOOK, setWorldLook, WORLD_GRADE_GLSL, type GradeLook } from './world-grade.ts';

const WARM: GradeLook = { shadows: [0.8, 1, 1.2], lights: [1.1, 1, 0.9], contrast: 1.2, saturation: 1.3, vibrance: 0.4, bright: [1.4, 0, 0.2], pale: 0.6 };

test('a blend starts at one look, ends at the other and passes half way', () => {
  assert.equal(blendLooks(PLAIN_LOOK, WARM, 0), PLAIN_LOOK);
  assert.equal(blendLooks(PLAIN_LOOK, WARM, 1), WARM);
  const half = blendLooks(PLAIN_LOOK, WARM, 0.5);
  assert.ok(Math.abs(half.shadows[0] - 0.9) < 1e-9);
  assert.ok(Math.abs(half.contrast - 1.1) < 1e-9);
  assert.ok(Math.abs(half.vibrance - 0.2) < 1e-9);
  assert.ok(Math.abs(half.bright[0] - 1.2) < 1e-9);
  assert.ok(Math.abs(half.pale - 0.3) < 1e-9);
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
  assert.deepEqual(material.uniforms['uLookBright']?.value, WARM.bright);
  assert.equal(material.uniforms['uLookPale']?.value, WARM.pale);
  setWorldLook(material, null);
  assert.equal(material.uniforms['uLookGraded']?.value, 0);
});

test('a brighter look rolls its highlights off to white without clipping or folding back', () => {
  const [, over, out] = /vec3 over = (.+);\n  return (.+);\n}$/.exec(WORLD_GRADE_GLSL) ?? [];
  assert.ok(over && out);
  const roll = new Function('lit', 'gain', `const { min, max } = Math, clamp = (value, low, high) => min(max(value, low), high), spare = gain - 1, over = ${over}; return ${out};`) as (lit: number, gain: number) => number;
  for (const gain of [1, 1.22, 1.32, 1.4]) {
    let last = 0;
    for (let lit = 0; lit <= gain; lit += 0.001) {
      const shown = roll(lit, gain);
      assert.ok(shown >= last - 1e-9 && shown <= 1 + 1e-9, `${lit} at gain ${gain} shows as ${shown}`);
      if (lit < 2 - gain) assert.ok(Math.abs(shown - lit) < 1e-9);
      last = shown;
    }
    assert.ok(Math.abs(roll(gain, gain) - 1) < 1e-9);
  }
});

test('a changed output shader fails loudly', () => {
  assert.throws(() => gradeWorldOutput(new THREE.ShaderMaterial({ fragmentShader: 'void main(){}' })), /anchor/);
});
