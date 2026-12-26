import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLAZE } from './finish.ts';
import { LAUNCH_LIGHT, launchLight, lightFall } from './launch-light.ts';
import { LAUNCH_SITE } from './launch-site.ts';

const { tint, reach, rise } = LAUNCH_LIGHT, { colour } = LAUNCH_SITE.blaze;
const climb = (high: number, flame: number): number => rise.left + (1 - rise.left) * Math.exp(-Math.max(high - rise.from - Math.max(flame, 0) * rise.follows, 0) / rise.metres);
const light = (away: number): number[] => tint.map((part, i) => part * (colour[i] ?? 0) / (1 + (away / reach) ** 2));

test('the flame burns on a wall beside the pad and leaves only a warm trace on one a kilometre away', () => {
  const plain = (away: number): number => colour[0] / (1 + (away / BLAZE.reach) ** 2), red = (away: number): number => light(away)[0] ?? 0;
  assert.ok(red(60) > 2 && red(300) < plain(300) / 2 && red(1000) < plain(1000) / 3);
  assert.ok(red(300) > red(600) * 3 && red(600) > red(1000) * 2, 'and it falls off all the way');
});

test('it is orange, because the night grade turns anything paler into cream', () => {
  const [r = 0, g = 0, b = 0] = light(400);
  assert.ok(r > g * 2 && g > b * 2);
});

test('it is strongest at the foot of a tower and climbs it with the rocket, without a step', () => {
  assert.ok(climb(8, -15) === 1 && climb(60, -15) < 0.6 && climb(110, -15) < 0.4 && climb(110, -15) > 0.2);
  assert.ok(climb(110, 100) > climb(110, 0) && climb(110, 260) === 1);
  for (let at = 0; at < 300; at++) assert.ok(climb(110, at + 1) - climb(110, at) < 0.01, `${at}`);
});

test('its text has only decimals and names the way it was asked for', () => {
  assert.equal(lightFall('way', 10), '(1.0 + dot(way, way) / 100.0)');
  assert.ok(launchLight('way').endsWith(`/ ${lightFall('way', reach)}`));
  assert.equal(launchLight('way').match(/(?<![\w.])\d+(?![\w.])/g), null);
});
