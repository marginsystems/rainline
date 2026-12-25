import assert from 'node:assert/strict';
import { test } from 'node:test';
import { smoothstep } from '../../../sim/math.ts';
import { calmScan, CAST_LIT, CAST_VERTEX, castWear, cloudy, gableWear, streaked, WEATHERING } from './weathering.ts';

const WHOLE = /(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g, { scan, wall, gable, stone, cast } = WEATHERING, average = scan[1];
const text = castWear({ from: 678, every: 3.9 }, { from: 690.9, every: 5.8 });

test('streaks and stains ask for values the scan really has, so they are seen at all', () => {
  for (const { level: [dark, clean], left } of [wall.streak, cast.streak]) assert.ok(dark < average * 0.6 && clean > average * 0.9 && clean < average * 1.1 && left > 0.6 && left < 0.9);
});

test('a calmed wall is as bright as before', () => {
  for (const { cloud: [least, more], calm } of [wall, cast]) assert.ok(calm > 0.6 && calm < 1 && least + more * average > 0.7 && least + more * average < 0.92);
  assert.ok(stone > 0.6 && stone < 1);
  assert.ok(gable.left > 0.5 && gable.fresh < 1.3 && gable.edge[0] < gable.edge[1] && gable.runs[0] < gable.runs[1]);
});

test('every number in the weathering is written as a decimal and every bracket closes', () => {
  for (const part of [text, calmScan(0.5), cloudy(wall.cloud, 'cloud'), streaked(wall.streak, 'streak'), gableWear('at', 'seed', 'noise', 'cloud'), CAST_VERTEX.body, CAST_LIT]) {
    assert.deepEqual((part.match(WHOLE) ?? []).filter((found) => !found.includes('instanceMatrix')), []);
    assert.equal(part.split('(').length, part.split(')').length);
    assert.doesNotMatch(part, /undefined|NaN/);
  }
});

test('joints in cast concrete never get thinner than a pixel, they fade instead', () => {
  assert.match(text, /castSoft = max\(vec2\(fwidth\(castAlong\), fwidth\(vMirage\.y\)\)/);
  assert.match(text, /min\(vec2\(0\.028\) \/ castSoft, vec2\(1\.0\)\)/);
});

test('at night the wall under a street lamp is held back, a dark stretch hardly, and the brighter one stays the brighter', () => {
  const text = CAST_LIT.replace(/^#.*$/gm, '').replace('float ', 'const ').replaceAll('max(', 'Math.max('), run = new Function('bakedNight', 'uTurn', 'vMirage', 'irradiance', 'bakedShare', 'smoothstep', `${text}; return irradiance;`) as (night: object, turn: number, at: object, light: number, share: number, soft: typeof smoothstep) => number;
  const left = (light: number, turn = 1, y = 0.5): number => run({ r: light, g: light * 0.8, b: light * 0.6 }, turn, { y }, light, 1, smoothstep);
  assert.ok(left(1) < 0.45 && left(1) > 0.35 && left(0.1) > 0.085);
  for (let light = 0.05; light < 1.2; light += 0.05) assert.ok(left(light + 0.05) > left(light), `${light}`);
  assert.equal(left(1, 0), 1);
  assert.equal(left(1, 1, 7), 1);
});
