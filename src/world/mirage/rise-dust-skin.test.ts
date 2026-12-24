import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nightShare } from '../../../sim/mirage/world.ts';
import { CLOD_VERTEX, CLOTH_FRAGMENT, CLOTH_VERTEX, DUST_SKIN, PUFF_FRAGMENT, PUFF_VERTEX, ROCK_FRAGMENT, SLAB_VERTEX } from './rise-dust-skin.ts';
import { RISE } from './rise-plan.ts';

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

test('dust is almost neutral by day, so it never looks yellow or brown, and cooler and darker at night', () => {
  const { albedo, key, sky, road } = DUST_SKIN;
  for (const [red, green, blue] of [albedo.high, key.day]) assert.ok(red >= green && green >= blue && red / blue < 1.16, `${red} ${green} ${blue}`);
  for (const colour of [sky.day, sky.night, key.night]) assert.ok(colour[2] > colour[0]);
  for (const light of [key, sky]) assert.ok(light.day[1] > light.night[1] * 6);
  assert.ok(road.dark < 1 && road.cool[2] > road.cool[0]);
});

test('in the last daylight the dust is pale earth, darker than plain day, and the thick air is of the same colour', () => {
  const { albedo: { high }, early, key, sky } = DUST_SKIN, lit = [(early.key[0] + early.sky[0]) * high[0], (early.key[1] + early.sky[1]) * high[1], (early.key[2] + early.sky[2]) * high[2]] as const;
  for (const [red, green, blue] of [lit, early.haze.colour]) assert.ok(green / red > 0.9 && green / red < 0.98 && blue / red > 0.8 && blue / red < 0.9, `${green / red} ${blue / red}`);
  for (const part of [0, 1, 2] as const) assert.ok(early.key[part] < key.day[part] && early.sky[part] < sky.day[part] && early.haze.colour[part] < lit[part]);
});

test('far puffs join into soft masses with a crisp front only until the night begins', () => {
  const { early: { haze, join, until }, bulk, fold } = DUST_SKIN;
  assert.ok(until[0] > 0.4 && until[1] <= nightShare(796) && join.metres[1] < 200 && haze.thick > 2 && haze.most <= DUST_SKIN.haze.most);
  assert.ok(join.fold[0] > fold.least && join.fold[0] < 1 && join.ball < 1 && join.shade < bulk.least && join.front > 0.5 && join.front < 1);
  assert.ok(PUFF_VERTEX.includes('joined = earlyDust() * (1.0 - aShape.y * '));
  for (const text of [PUFF_FRAGMENT, CLOTH_FRAGMENT, ROCK_FRAGMENT]) assert.ok(text.includes('mix(mix(day, early, earlyDust()), late, night)') && text.includes('float thick = earlyDust()'));
});

test('a cloud has a bright side and a shaded one and is darker at the ground', () => {
  const { albedo, bulk, fold, key, low, sky } = DUST_SKIN;
  assert.ok(bulk.least < 0.5 && fold.least < 0.5 && low.key < 1 && low.sky < 1 && albedo.low[1] < albedo.high[1]);
  assert.ok((key.day[1] + sky.day[1]) / (sky.day[1] * sky.least) > 5);
});

test('the shader moves the dust exactly as the plan does', () => {
  assert.ok(PUFF_VERTEX.includes(`size * ${RISE.sit})`) && PUFF_VERTEX.includes('vec3(0.05, 0.0, 3.1) * aMove.z * age'));
  assert.ok(PUFF_VERTEX.includes('ground = aFrom.y - aMove.w * gone') && PUFF_VERTEX.includes('aWay.y * gone + aMove.y * age'));
  assert.ok(CLOD_VERTEX.includes(`${RISE.clods.falls / 2}.0 * age * age`));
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
