import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { groundLaid } from './land.ts';
import { RISING } from './rise-plan.ts';
import { FEET, TORN, TORN_BOX, TORN_GLSL } from './torn-ground.ts';

test('the ground is torn open around every rising tower and nowhere else', () => {
  assert.equal(FEET.length, RISING.length);
  for (const [i, [x, z, half]] of FEET.entries()) {
    const { stand, ledges: [base] } = RISING[i] ?? { stand: [0, 0, 0], ledges: [] };
    assert.ok(base && x === stand[0] && z === stand[1] && half * 2 >= Math.min(base[0], base[1]) && half * 2 <= Math.max(base[0], base[1]));
    for (const [at, [low, high]] of [[x, TORN_BOX.x], [z, TORN_BOX.z]] as const) assert.ok(at - half - TORN.cracks.long[1] >= low - 1 && at + half + TORN.cracks.long[1] <= high + 1);
  }
  assert.ok((TORN_BOX.x[1] - TORN_BOX.x[0]) * (TORN_BOX.z[1] - TORN_BOX.z[0]) < 120_000);
});

test('the earth opens before the first roof comes through and has closed again when the night is full', () => {
  assert.ok(TORN.opens[0] > 0 && TORN.opens[1] <= 0.34 && TORN.closes[0] > TORN.opens[1] && TORN.closes[1] === 1);
  assert.ok(TORN_GLSL.includes('if (torn <= 0.0 ||'));
});

test('torn earth is dark, the cracks are the darkest and nothing in it is brown', () => {
  const { deep, earth: { tint } } = TORN;
  for (const [red, , blue] of [deep, tint]) assert.ok(red < 0.05 && red >= blue && red - blue < 0.01);
  assert.ok(deep[0] < tint[0] / 3);
});

test('a crack narrower than a pixel fades instead of flickering', () => {
  assert.ok(TORN_GLSL.includes('soft = max(print, ') && TORN_GLSL.includes('seen = clamp(wide / soft, 0.0, 1.0)') && TORN_GLSL.includes('clamp(gap / soft, 0.0, 1.0)'));
});

test('how many towers tear the ground is read from the turn, so the graphics compiler keeps one loop and does not write it out for every tower', () => {
  assert.match(TORN_GLSL, new RegExp(`int feet = uTurn < 1\\.0 \\? ${FEET.length} : 0;\\s+for \\(int i = 0; i < feet; i\\+\\+\\)`));
});

test('the shader of the torn ground is whole and the hill uses it', () => {
  for (const [found] of TORN_GLSL.matchAll(/(?:smoothstep|clamp|mix|step|max|min|mod|vec[234])\((?:[^()]|\([^()]*\))*\)/g)) assert.doesNotMatch(found, /(?<![\w.[])\d+(?![\w.\]])/, found);
  for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(TORN_GLSL.split(open).length, TORN_GLSL.split(close).length);
  assert.doesNotMatch(TORN_GLSL, /undefined|NaN|Infinity/);
  const land = readFileSync(new URL('./land.ts', import.meta.url), 'utf8');
  assert.ok(land.indexOf('clothe(ground.colour') > 0 && land.indexOf('clothe(ground.colour') < land.indexOf('tearGround(ground.colour'));
  const laid = groundLaid({ found: 'FOUND', dressed: 'DRESSED' }).join('\n');
  assert.ok(laid.indexOf('FOUND') < laid.indexOf('groundAt(') && laid.indexOf('groundAt(') < laid.indexOf('DRESSED') && laid.indexOf('DRESSED') < laid.indexOf('diffuseColor.rgb = ground.colour'));
});
