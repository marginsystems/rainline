import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coastGradedOutput, GRADE_DAY_UNIFORM, setGradeDaylight } from './coast-grade.ts';

test('the coast grade wraps the AgX tone map and starts at the night curve', () => {
  const output = coastGradedOutput();
  assert.ok(output.material.fragmentShader.includes('coastGrade(AgXToneMapping(gl_FragColor.rgb))'));
  assert.ok(output.material.fragmentShader.includes(`uniform float ${GRADE_DAY_UNIFORM};`));
  assert.equal(output.material.uniforms[GRADE_DAY_UNIFORM]?.value, 0);
});

test('daylight moves the grade toward the day curve and stays in range', () => {
  const output = coastGradedOutput();
  setGradeDaylight(output, 0.4);
  assert.equal(output.material.uniforms[GRADE_DAY_UNIFORM]?.value, 0.4);
  setGradeDaylight(output, 3);
  assert.equal(output.material.uniforms[GRADE_DAY_UNIFORM]?.value, 1);
  setGradeDaylight(output, -1);
  assert.equal(output.material.uniforms[GRADE_DAY_UNIFORM]?.value, 0);
});

test('every grade constant reaches GLSL as a float', () => {
  const shader = coastGradedOutput().material.fragmentShader;
  assert.ok(!/mix\(1, /.test(shader));
  assert.ok(shader.includes('mix(1.0, 1.25,'));
});
