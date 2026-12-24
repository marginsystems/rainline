import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GUSSET, rimPlanes, SKIN, STEEL_SKIN, steelShader } from './steel-skin.ts';

const REACH = 350, shader = steelShader(REACH), parts = [shader.declare, shader.normal, shader.fragment, shader.lit], text = parts.join('\n');
const count = (part: string, letter: string): number => part.split(letter).length - 1;

test('the steel shader is whole and every number in it is a float', () => {
  assert.doesNotMatch(text, /undefined|NaN|Infinity|\[object/);
  for (const part of parts) for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(count(part, open), count(part, close), `${open} in ${part.slice(0, 40)}`);
  const plain = text.replace(/for \(int row = 0; row < 2; row\+\+\)|row == 0|viewMatrix\[1\]/g, '');
  assert.doesNotMatch(plain, /(?<![\w.])\d+(?![\w.])/);
});

test('every name the steel brings along is its own, so it cannot meet a name of the shared finish', () => {
  for (const [, name = ''] of shader.fragment.matchAll(/^(?:float|vec2|vec3) (\w+)/gm)) assert.match(name, /^steel/);
  for (const [, name = ''] of shader.declare.matchAll(/^(?:void|float|vec2|#define) (\w+)/gm)) assert.match(name, /^steel/);
});

test('a line on the steel keeps its share of light however small it gets on the screen', () => {
  const body = /float steelLine\(float away, float reach, float soft\)\{ return (.+?); \}/.exec(shader.declare)?.[1] ?? '';
  const line = new Function('away', 'reach', 'soft', `const { min, max } = Math, clamp = (value, low, high) => min(max(value, low), high); return ${body};`) as (away: number, reach: number, soft: number) => number;
  const step = 0.0005, half = 0.02;
  for (const pixel of [0.001, 0.01, 0.04, 0.2]) {
    let light = 0;
    for (let away = -0.5; away <= 0.5; away += step) light += line(away, half, pixel) * step;
    assert.ok(Math.abs(light - half * 2) < half * 0.06, `${pixel} m per pixel gives ${light}`);
  }
});

test('rivets, seams and lacing are left to their mean tone before they can sparkle', () => {
  assert.ok(STEEL_SKIN.rivet.close[1] <= 1.5 && STEEL_SKIN.laced.mean[1] <= 1);
  assert.ok(shader.declare.includes('steelTilt += off') && shader.declare.includes('* head * close'));
  assert.ok(shader.normal.includes(`vMember.y > ${SKIN.plate - 0.5}`), 'a plain bar draws no plate work');
});

test('the night belongs to the steel only once the stored light is there', () => {
  assert.ok(shader.lit.includes('steelNight = uTurn * uBaked'));
  assert.ok(shader.lit.includes(String(REACH ** 2)));
  assert.ok(STEEL_SKIN.night.lamp < 0.4 && STEEL_SKIN.night.car < STEEL_SKIN.night.lamp && STEEL_SKIN.night.fire < 1);
  assert.ok(STEEL_SKIN.night.sky[0] < STEEL_SKIN.night.sky[1] / 2, 'undersides stay dark');
});

test('the launch warms the steel and cannot burn it out', () => {
  const { fire, most } = STEEL_SKIN.night, held = (light: number): number => light * fire / (1 + light * fire / most), lit = shader.lit.indexOf(`totalEmissiveRadiance *= ${fire}`);
  assert.ok(lit >= 0 && shader.lit.indexOf(`totalEmissiveRadiance /= 1.0 + luminance(totalEmissiveRadiance) / ${most}`) > lit);
  assert.ok(held(0.01) > 0.007 && held(5) < 0.08);
});

test('the rim of a joint plate is closed around its middle', () => {
  for (const outline of [GUSSET.large, GUSSET.small]) {
    const planes = rimPlanes(outline);
    assert.equal(planes.length, outline.length + 1);
    for (const [x, y, away] of planes) {
      assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-9 && away > 0);
      for (const corner of outline) assert.ok(corner[0] * x + corner[1] * y <= away + 1e-9);
    }
  }
});
