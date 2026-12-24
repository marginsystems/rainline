import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { FACADE } from './facade.ts';
import { floodAt, FRONTAGE } from './frontage.ts';
import { coarseLocator } from './ground-plan.ts';

const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), { walls, stone } = planCity(track), { flood, nearTag } = FACADE, houses = new Map<number, [number, number]>();
for (let i = 0; i < walls.count; i++) {
  if (walls.tags[i * 4 + 2] !== flood.tag) continue;
  const { station } = locate(walls.positions[i * 3] ?? 0, walls.positions[i * 3 + 2] ?? 0), seed = walls.tags[i * 4] ?? 0, [from, to] = houses.get(seed) ?? [Infinity, -Infinity];
  houses.set(seed, [Math.min(from, station), Math.max(to, station)]);
}

test('one house stands in flood light at each of the listed places', () => {
  assert.equal(houses.size, FRONTAGE.flooded.at.length);
  for (const at of FRONTAGE.flooded.at) assert.ok([...houses.values()].some(([from, to]) => at > from && at < to), String(at));
});

test('only the stone of a floodlit house glows, and less and less towards its roof', () => {
  const lit = stone.filter(({ near, glow = 0 }) => near && glow > 0);
  assert.ok(lit.length > 100);
  for (const { x, z, glow = 0 } of lit) {
    const { station } = locate(x, z);
    assert.ok(glow <= FRONTAGE.flooded.glow && [...houses.values()].some(([from, to]) => station > from - 1 && station < to + 1), station.toFixed(0));
  }
  assert.ok(floodAt(-2) === 1 && floodAt(0) === 1 && floodAt(4) < 0.6 && floodAt(4) > floodAt(9) && floodAt(9) > 0);
});

test('the mark of a floodlit house never reads as a shop front, because the baked light counts from there', () => {
  assert.ok(flood.tag > nearTag && flood.tag <= 0.5);
});
