import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillShader, RUIN_SKIN, ruinShader } from './aqueduct-skin.ts';

const stone = ruinShader(), fill = fillShader(), parts = [stone, fill].flatMap(({ vertex, declare, normal, fragment, lit }) => [vertex.declare, vertex.body, declare, normal, fragment, lit]), text = parts.join('\n');
const count = (part: string, letter: string): number => part.split(letter).length - 1;
const light = ([r, g, b]: readonly [number, number, number]): number => r * 0.2126 + g * 0.7152 + b * 0.0722;

test('the stone shader is whole and every number in it is a float', () => {
  assert.doesNotMatch(text, /undefined|NaN|Infinity|\[object/);
  for (const part of parts) for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(count(part, open), count(part, close), part.slice(0, 40));
  assert.doesNotMatch(text.replace(/tbn\[[01]\]/g, ''), /(?<![\w.])\d+(?![\w.])/);
});

test('every name the stone brings along is its own', () => {
  for (const [, name = ''] of `${stone.fragment}\n${fill.fragment}`.matchAll(/^(?:float|vec2|vec3) (\w+)/gm)) assert.match(name, /^ruin/);
});

test('one block differs little from the next, and less with distance', () => {
  const { sheet, stone: base } = RUIN_SKIN, steps = sheet.span[1] - sheet.span[0];
  assert.ok(2 ** (steps * sheet.share[1]) < 3 && sheet.far < 1);
  assert.ok(RUIN_SKIN.distant > 0.85 && RUIN_SKIN.distant < 1, 'the distant model has no dark joints, so it takes their tone');
  assert.ok(light(base) > 0.09 && light(base) < 0.2, 'sunlit stone stays below the white of a car');
});

test('stains sit under the ledges and moss at the foot, all darker than the clean stone', () => {
  const { stone: base, streak, foot, moss, weather, fill: inside } = RUIN_SKIN;
  for (const colour of [streak.colour, foot.stain, moss.colour, weather.crust, inside.dark]) assert.ok(light(colour) < light(base) * 0.75);
  assert.ok(moss.colour[1] > moss.colour[0] && moss.colour[1] > moss.colour[2] * 2);
  streak.tops.forEach((top, i) => assert.ok(top > streak.ledges[i as 0 | 1] && top < streak.ledges[(i + 1) as 1 | 2]));
});

test('fine grain is gone before it can sparkle', () => {
  assert.ok(stone.normal.includes('* ruinClose') && stone.fragment.trimEnd().endsWith('* ruinClose;'));
  assert.ok(RUIN_SKIN.grain.close[0] < RUIN_SKIN.grain.close[1] && RUIN_SKIN.grain.close[1] < 0.1);
});
