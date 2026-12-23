import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FRONT } from './front-stone.ts';
import { FRONT_PARS, FRONT_WEAR, WEAR } from './tunnel-front.ts';

test('the weather follows the shape of the front', () => {
  for (const text of [FRONT_PARS, FRONT_WEAR]) assert.ok(!/undefined|NaN|\[object/.test(text));
  assert.ok(FRONT_WEAR.includes('vWall.w - vWall.y'));
  assert.equal(FRONT_WEAR.split('(').length, FRONT_WEAR.split(')').length);
});

test('soot stays above the cars and damp stays at the foot', () => {
  assert.ok(WEAR.soot.rise[0] > WEAR.damp.reach[1]);
  assert.ok(WEAR.soot.rise[1] < FRONT.cornice.at);
});

test('weather only ever darkens clean stone, and never to black', () => {
  for (const { colour } of [WEAR.soot, WEAR.streak, WEAR.damp]) assert.ok(colour.every((value) => value > 0.1 && value < 1), colour.join());
});
