import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { facadeMaterial } from './facade.ts';
import { FACADE_LIGHT, FACADE_LIT } from './facade-light.ts';
import { createMirageUniforms } from './finish.ts';

const WHOLE = /(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g, INDEX = /int\([^;]*;|textureSize\([^)]*\)/g, OPENING = 'float facadeGlass', CLOSING = '#include <lights_physical_fragment>';

function shaderOf(baked: boolean): string {
  const material = facadeMaterial(createMirageUniforms(), 'facade', { world: 'night', baked }), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader.fragmentShader;
}

test('no whole number slips into the tower shader, because one alone turns the picture black', () => {
  const shader = shaderOf(true), body = shader.slice(shader.indexOf(OPENING), shader.indexOf(CLOSING));
  assert.ok(body.length > 5000);
  assert.deepEqual([body, FACADE_LIT].flatMap((text) => text.replace(INDEX, '').match(WHOLE) ?? []).filter((found) => !/^\? ?0$/.test(found)), []);
});

test('the evening light on the walls is only asked for where a baked light exists', () => {
  assert.ok(shaderOf(true).includes(FACADE_LIT));
  assert.ok(!shaderOf(false).includes('eveningShare'));
});

test('the glass gives up the evening sky and takes the night city without a jump, and the lamps come on along with it', () => {
  const { nightfall: [from, until], lamps } = FACADE_LIGHT, steps = 1000;
  let before = [0, lamps.evening];
  for (let i = 0; i <= steps; i++) {
    const turned = i / steps, now = [smoothstep(from, until, turned), lamps.evening + (1 - lamps.evening) * smoothstep(lamps.from, lamps.until, turned)];
    now.forEach((value, k) => {
      const last = before[k] ?? 0;
      assert.ok(value >= last && value - last < 4 / steps, `at ${turned}`);
    });
    before = now;
  }
  assert.deepEqual(before, [1, 1]);
});
