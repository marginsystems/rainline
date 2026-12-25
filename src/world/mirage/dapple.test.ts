import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { fadedDepth } from './crossfade.ts';
import { DAPPLE, DAPPLE_GLSL } from './dapple.ts';
import { createMirageUniforms } from './finish.ts';

const SHADOW_TEXEL = 0.073;

const maths = 'const fract = (value) => value - Math.floor(value), mod = (value, size) => value - size * Math.floor(value / size);';
const step = (found: RegExp): string => {
  const [, text] = found.exec(DAPPLE_GLSL.pars) ?? [];
  assert.ok(text, String(found));
  return text;
};
const placed = new Function('p', `${maths} return ${step(/^  p = (.+);$/m)};`) as (p: number) => number;
const hashed = new Function('p', `${maths} const both = ${step(/^  float both = (.+);$/m)}; return ${step(/^  return (fract.+);$/m)};`) as (p: { readonly x: number; readonly y: number }) => number;

function noise(x: number, y: number): number {
  const column = Math.floor(x), row = Math.floor(y), ease = (t: number): number => t * t * (3 - 2 * t), at = (i: number, j: number): number => hashed({ x: placed(column + i), y: placed(row + j) }), u = ease(x - column);
  return lerp(lerp(at(0, 0), at(1, 0), u), lerp(at(0, 1), at(1, 1), u), ease(y - row));
}

const letsSunThrough = (across: number, up: number): boolean => DAPPLE.cells.reduce((sum, cell, i) => sum + noise(across / cell, up / cell) * (DAPPLE.weights[i] ?? 0), 0) < DAPPLE.open;

test('about a quarter of a crown lets the sun through, everywhere on the map', () => {
  for (const [x, y] of [[0, 0], [-410, 230], [90, -640]] as const) {
    let open = 0, all = 0;
    for (let across = 0; across < 40; across += 0.13) for (let up = 0; up < 40; up += 0.13) {
      all++;
      if (letsSunThrough(x + across, y + up)) open++;
    }
    assert.ok(open / all > 0.18 && open / all < 0.34, `${open / all} at ${x}, ${y}`);
  }
});

test('a fleck of light is wider than three texels of the shadow, so it does not crawl', () => {
  assert.ok(Math.min(...DAPPLE.cells) > SHADOW_TEXEL * 3);
  let flips = 0, steps = 0;
  for (let row = 0; row < 60; row++) for (let across = 0; across < 30; across += 0.01) {
    steps++;
    if (letsSunThrough(across, row * 0.7) !== letsSunThrough(across + 0.01, row * 0.7)) flips++;
  }
  assert.ok(flips / steps < 0.04, String(flips / steps));
});

test('the shade is cut in the space of the light, never by the clock or the screen, and its text holds decimals only', () => {
  const leaf = new THREE.MeshStandardMaterial({ alphaTest: 0.4, side: THREE.DoubleSide }), depth = fadedDepth(leaf, createMirageUniforms(), { fade: 'detail', world: 'both', pars: DAPPLE_GLSL.pars, cutout: DAPPLE_GLSL.cut });
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
  Reflect.apply(depth.onBeforeCompile, depth, [shader, null]);
  const { fragmentShader } = shader, text = `${DAPPLE_GLSL.pars}\n${DAPPLE_GLSL.cut}`;
  assert.ok(fragmentShader.indexOf('varying vec3 vShade;') >= 0 && fragmentShader.indexOf('varying vec3 vShade;') < fragmentShader.indexOf(DAPPLE_GLSL.cut) && fragmentShader.indexOf(DAPPLE_GLSL.pars) < fragmentShader.indexOf(DAPPLE_GLSL.cut));
  assert.ok(text.includes('vShade.xy') && !/uTime|gl_FragCoord|undefined|NaN/.test(text));
  assert.deepEqual(text.match(/(?<![\w.])\d+(?![\w.])/g), null);
});
