import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clamp } from '../../../sim/math.ts';
import { hazeAt } from './finish.ts';
import { CLOD_VERTEX, CLOTH_FRAGMENT, CLOTH_VERTEX, DUST_SKIN, dustLightAt, PUFF_FRAGMENT, PUFF_VERTEX, ROCK_FRAGMENT, SLAB_VERTEX } from './rise-dust-skin.ts';
import { RISE } from './rise-plan.ts';
import { DUSK, MIRAGE_SKY } from './sky.ts';

const shaders = { PUFF_VERTEX, PUFF_FRAGMENT, CLOTH_VERTEX, CLOTH_FRAGMENT, CLOD_VERTEX, SLAB_VERTEX, ROCK_FRAGMENT }, pairs = [[PUFF_VERTEX, PUFF_FRAGMENT], [CLOTH_VERTEX, CLOTH_FRAGMENT], [CLOD_VERTEX, ROCK_FRAGMENT], [SLAB_VERTEX, ROCK_FRAGMENT]] as const;

test('every number in the dust shaders is written as a decimal, every bracket closes and no value is missing', () => {
  for (const [name, text] of Object.entries(shaders)) {
    for (const [found] of text.matchAll(/(?:smoothstep|clamp|mix|step|max|min|mod|vec[234])\((?:[^()]|\([^()]*\))*\)/g)) assert.doesNotMatch(found, /(?<![\w.[])\d+(?![\w.\]])/, `${name}: ${found}`);
    for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(text.split(open).length, text.split(close).length, `${name} leaves ${open} open`);
    assert.doesNotMatch(text, /undefined|NaN|Infinity|\[object/, name);
  }
});

test('what the corners send reaches the pixels', () => {
  const sent = (text: string): string[] => [...text.matchAll(/varying (vec\d \w+);/g)].map(([, name = '']) => name);
  for (const [vertex, fragment] of pairs) {
    assert.deepEqual(sent(vertex), sent(fragment));
    for (const name of sent(vertex)) assert.ok(vertex.split(name.slice(5)).length > 3, `${name} is not set for hidden corners`);
  }
});

test('the gold goes with the real sun, and what is left is a dim blue that never jumps', () => {
  const steps = 200, luma = ([red, green, blue]: readonly [number, number, number]): number => red * 0.2126 + green * 0.7152 + blue * 0.0722;
  let last = dustLightAt(0);
  for (let i = 1; i <= steps; i++) {
    const now = dustLightAt(i / steps);
    assert.ok(luma(now.key) <= luma(last.key) + 1e-9 && luma(now.air) <= luma(last.air) + 1e-9 && luma(now.lamp) >= luma(last.lamp) - 1e-9, String(i));
    assert.ok(luma(last.key) - luma(now.key) < 0.03, `the sun goes out at ${i / steps}`);
    last = now;
  }
  const early = dustLightAt(0.2), late = dustLightAt(MIRAGE_SKY.nightTurn), { sun, glow } = DUST_SKIN.hours;
  assert.ok(early.key[0] > early.key[1] * 1.4 && early.key[1] > early.key[2] * 1.4, 'the last sun is gold');
  assert.ok(luma(late.key) < luma(early.key) / 3 && Math.abs(late.key[0] / late.key[1] - glow[0] / glow[1]) < 1e-9, 'only the glow of the sky is left');
  assert.ok(luma(dustLightAt(1).key) === 0 && last.air[2] > last.air[0] && last.lamp[0] > last.lamp[2] && luma(sun) > luma(glow) * 2);
});

test('dust is dark earth that hugs the ground, thins out upwards and lets light through only where it is thin', () => {
  const { albedo, body, bulk, flat, foot, low, relief, shut, stands, tear } = DUST_SKIN, through = (toward: number, thick: number): number => Math.exp(-clamp(shut.middle - shut.lean * toward, 0, 1) * shut.side - thick * shut.back);
  assert.ok(albedo.low[1] < albedo.high[1] * 0.7 && albedo.high[0] / albedo.high[2] < 1.16);
  assert.ok(through(0.7, 0.1) > 0.65 && through(-0.6, 0.9) < 0.12, 'light from behind comes through thin dust only');
  assert.ok(relief.slope < 1 && relief.least > 0.3 && relief.crease[0] > 0.7 && bulk.least >= 0.5 && low.key < 0.5 && low.key < low.sky, 'no puff is dark on one side and bright on the other like a ball');
  assert.ok(tear.eats[0] < tear.eats[1] && tear.open > tear.whole && tear.most < 1 && body.gaps[0] < 0.5 && flat.tall < 0.8 && foot[0] < 0 && foot[1] > 0, 'old dust is torn more, and nothing is divided by zero');
  const left = (thin: 0 | 1, high: number): number => Math.exp(-Math.max(high - stands.from[thin], 0) / stands.fall[thin]);
  assert.ok(left(0, 3) > 0.9 && left(0, 14) < 0.35 && left(0, 24) < 0.1 && left(1, 45) < 0.1 && left(1, 20) > left(0, 20) * 2);
});

test('the streaks belong to the place and not to a puff, lie along the ground and take the colour of the haze behind them', () => {
  const { haze, streaks: { along, up, leans } } = DUST_SKIN, streak = Math.hypot(...along);
  assert.ok(up > streak * 2.5 && leans < streak && haze.share.every((share) => share > 0.25 && share < 0.6));
  assert.ok(PUFF_VERTEX.includes('vLump = vec4(dot(vPlace.xz, ') && PUFF_FRAGMENT.includes('dustColour(vPuff.w), fogColor * '));
});

test('the dust stands in the same air as the towers behind it, and no program declares a name twice', () => {
  for (const text of [PUFF_FRAGMENT, CLOTH_FRAGMENT, ROCK_FRAGMENT]) assert.ok(text.includes(hazeAt('vPlace.xyz')));
  for (const [name, text] of Object.entries(shaders)) {
    const declared = [...text.matchAll(/(?:uniform|attribute|varying) \w+ (\w+);/g)].map(([, found]) => found);
    assert.equal(new Set(declared).size, declared.length, name);
  }
});

test('the shader moves the dust exactly as the plan does', () => {
  assert.ok(PUFF_VERTEX.includes(`size * ${RISE.sit})`) && PUFF_VERTEX.includes('vec3(0.05, 0.0, 3.1) * aMove.z * age'));
  assert.ok(PUFF_VERTEX.includes('ground = aFrom.y - aMove.w * gone') && PUFF_VERTEX.includes('aWay.y * gone + aMove.y * age'));
  assert.ok(CLOD_VERTEX.includes(`${RISE.clods.falls / 2}.0 * age * age`));
});

test('the dust is lit from where the evening sun stands', () => {
  const [x, , z] = RISE.light, [sunX, sunY, sunZ] = DUSK.sun;
  assert.ok(Math.abs(Math.atan2(z, x) - Math.atan2(sunZ, sunX)) < 0.02 && RISE.light[1] > sunY);
  for (const text of [PUFF_VERTEX, ROCK_FRAGMENT]) assert.ok(text.includes('normalize(uDayWay + '));
});

test('every puff is framed tightly, so no empty pixels are drawn', () => {
  const { boxes, sheet } = DUST_SKIN;
  assert.equal(boxes.length, sheet.cells ** 2);
  for (const [left, low, right, high] of boxes) assert.ok(left >= -1 && low >= -1 && right <= 1 && high <= 1 && right - left > 1 && high - low > 1);
  assert.ok(boxes.reduce((sum, [left, low, right, high]) => sum + (right - left) * (high - low) / 4, 0) / boxes.length < 0.7);
});

test('two texture reads for a puff, none for curtains, clods and slabs', () => {
  assert.equal(PUFF_FRAGMENT.split('texture2D(').length - 1, 2);
  for (const text of [CLOTH_FRAGMENT, ROCK_FRAGMENT, CLOTH_VERTEX, CLOD_VERTEX, SLAB_VERTEX, PUFF_VERTEX]) assert.ok(!text.includes('texture'));
});

test('fine strands in a curtain melt away before they are thinner than a pixel', () => {
  assert.match(CLOTH_FRAGMENT, /mix\(dustNoise\([^;]+, 0\.5, smoothstep\([^;]+fwidth\(vCloth\.x\)/);
});
