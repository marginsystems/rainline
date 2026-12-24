import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { facadeMaterial } from './facade.ts';
import { FACADE_LIGHT, FACADE_LIT, lampSplit } from './facade-light.ts';
import { createMirageUniforms } from './finish.ts';
import { RETAINING } from './retaining.ts';

const WHOLE = /(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g, INDEX = /int\([^;]*;|textureSize\([^)]*\)/g, OPENING = 'float facadeGlass', CLOSING = '#include <lights_physical_fragment>';

function shaderOf(baked: boolean): string {
  const material = facadeMaterial(createMirageUniforms(), 'facade', { world: 'night', baked }), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader.fragmentShader;
}

test('no whole number slips into the tower shader, because one alone turns the picture black', () => {
  const shader = shaderOf(true), body = shader.slice(shader.indexOf(OPENING), shader.indexOf(CLOSING));
  assert.ok(body.length > 5000);
  assert.deepEqual([body, FACADE_LIT, lampSplit(RETAINING.split)].flatMap((text) => text.replace(INDEX, '').match(WHOLE) ?? []).filter((found) => !/^\? ?0$/.test(found)), []);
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

test('stone away from the lamps is darker and cooler than stone under them, and never violet', () => {
  const light = ([red, green, blue]: readonly [number, number, number]): number => red * 0.2126 + green * 0.7152 + blue * 0.0722;
  for (const { plain, lamp, glow, low, high } of [FACADE_LIGHT.split, RETAINING.split]) {
    assert.ok(lamp[0] < lamp[1] && plain > 0.5 && plain < 1 && glow[0] > glow[1] && glow[1] > glow[2], 'a pool of light is cream');
    for (const dark of [low, high]) assert.ok(dark[0] < dark[1] && dark[1] < dark[2] && light(dark) < light(glow) * 0.9, dark.join(' '));
  }
});

test('the evening glass runs from warm above the roofs to blue overhead', () => {
  const { low, high, rise, top, away, toward, cloud } = FACADE_LIGHT.run;
  assert.ok(low[0] > low[1] && low[1] > low[2] && high[0] < high[1] && high[1] < high[2]);
  assert.ok(rise[0] < rise[1] && top[0] < top[1] && rise[1] < top[1] && away < 1 && toward > 1);
  assert.ok(cloud.share[0] < cloud.share[1] && cloud.lit[0] > cloud.lit[2] && cloud.clear[0] < cloud.clear[2], 'clouds catch the sun, the clear sky between them is blue');
});
