import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WIDTH } from '../../../sim/mirage/course.ts';
import { terraced } from './ground-plan.ts';
import { clearOfCars, footing, planLoose, planPosts, planStones, ROADSIDE } from './roadside-plan.ts';

test('posts, kilometre stones and signs stand outside the wall the car slides along', () => {
  for (const { lateral } of [...planPosts(), ...planStones()]) assert.ok(Math.abs(lateral) > WIDTH.wall, String(lateral));
  for (const lateral of ROADSIDE.sign.lateral) assert.ok(Math.abs(lateral) > WIDTH.wall + 0.3, String(lateral));
});

test('only pebbles lie where a car can drive', () => {
  const loose = planLoose();
  assert.ok(loose.length > 2000, String(loose.length));
  for (const { lateral, size } of loose) {
    assert.ok(clearOfCars(lateral, size), `${lateral} ${size}`);
    assert.ok(Math.abs(lateral) > WIDTH.road, String(lateral));
  }
});

test('nothing is planted inside the painted wall of the vineyard', () => {
  for (const { station, lateral } of [...planPosts(), ...planStones(), ...planLoose()]) assert.ok(!(terraced(station % 2595.64) && lateral > ROADSIDE.paved), String(station));
});

test('the footing follows the crest of the road at its edge', () => {
  assert.ok(footing(2090, 11) > footing(2060, 11) + 0.4);
  assert.ok(Math.abs(footing(2090, 13) - footing(2060, 13)) < 1e-9);
});
