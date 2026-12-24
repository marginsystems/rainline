import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { coastGradedOutput } from './coast-grade.ts';
import { SMOOTH_READ, smoothOutput } from './edge-smoothing.ts';
import { createLensShader } from './lens-pass.ts';
import { markStreak, STREAK_MARK, unweaveOutput, UNWEAVE } from './streak-weave.ts';

const part = (value: number): number => value - Math.floor(value);
const dither = (x: number, y: number): number => part(52.9829189 * part(x * 0.06711056 + y * 0.00583715));

test('four neighbours spread their samples evenly along a streak', () => {
  for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) {
    const found = [dither(x, y), dither(x + 1, y), dither(x, y + 1), dither(x + 1, y + 1)].sort((a, b) => a - b), first = found[0] ?? 0;
    const holes = found.map((value, i) => (found[i + 1] ?? first + 1) - value);
    assert.ok(Math.max(...holes) < 0.34, `${x} ${y}`);
  }
});

test('the blur marks its streaks in the fourth channel and never the fire of the exhaust', () => {
  const shader = createLensShader().fragmentShader, blur = shader.slice(shader.indexOf('vec3 shutterBlur('), shader.indexOf('float heatHash('));
  assert.match(shader, /shutterDither\(vec2 pixel\)\{ return fract\(52\.9829189 \* fract\(dot\(pixel, vec2\(0\.06711056, 0\.00583715\)\)\)\); \}/);
  assert.ok(shader.indexOf(STREAK_MARK) < shader.indexOf('vec3 shutterBlur('));
  assert.ok(blur.includes(markStreak('max(passing, owned)')));
  assert.ok(blur.indexOf('return sharp;') < blur.indexOf(markStreak('max(passing, owned)')));
  assert.ok(shader.includes('gl_FragColor = vec4(colour, streaked * known);'));
});

test('the last draw joins four neighbours of a streak in one read and leaves the picture opaque', () => {
  const { material } = coastGradedOutput(), screen = new THREE.Vector2(640, 360);
  smoothOutput(material);
  const unweave = unweaveOutput(material, SMOOTH_READ, screen), { uWeave, uWeaveSize } = material.uniforms;
  assert.ok(material.fragmentShader.includes(`${SMOOTH_READ}\n${UNWEAVE}`));
  assert.equal(material.fragmentShader.split('void main()').length, 2);
  assert.equal(UNWEAVE.split('texture2D(').length, 2);
  assert.ok(UNWEAVE.endsWith('gl_FragColor.a = 1.0;'));
  assert.deepEqual([uWeave?.value, uWeaveSize?.value === screen], [0, true]);
  unweave(true);
  assert.equal(uWeave?.value, 1);
  unweave(false);
  assert.equal(uWeave?.value, 0);
  assert.throws(() => unweaveOutput(new THREE.ShaderMaterial({ fragmentShader: 'void main(){}' }), SMOOTH_READ, screen));
});
