import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATION } from '../../../sim/mirage/course.ts';
import { LAND, terraced, VERGE, vergeHeight } from './ground-plan.ts';
import { ROCK_WALL, walled, wallTop } from './wall.ts';

test('the rock wall rises and falls, but never steps', () => {
  const tops: number[] = [];
  for (let station = ROCK_WALL.walls[0]; station < ROCK_WALL.walls[0] + 600; station += 1) tops.push(wallTop(station));
  assert.ok(Math.max(...tops) - Math.min(...tops) > 1.5);
  assert.ok(Math.min(...tops) >= ROCK_WALL.low && Math.max(...tops) <= ROCK_WALL.high);
  tops.slice(1).forEach((top, i) => assert.ok(Math.abs(top - (tops[i] ?? top)) < 0.4, String(i)));
});

test('the vineyard keeps one level and no rock wall, and the tunnel has none', () => {
  const middle = (LAND.terracesFrom + LAND.terracesTo) / 2;
  assert.ok(terraced(middle));
  assert.equal(wallTop(middle), LAND.terraceTop);
  assert.equal(walled(middle), false);
  assert.equal(walled((STATION.tunnelFrom + STATION.tunnelTo) / 2), false);
  assert.equal(walled(2300), true);
});

test('the verge leaves the road level and climbs to the foot of the wall', () => {
  assert.equal(vergeHeight(VERGE.from), VERGE.lift);
  assert.equal(vergeHeight(VERGE.to), VERGE.lift + VERGE.rise);
  assert.ok(vergeHeight(VERGE.from + 0.5) - VERGE.lift < 0.02);
});
