import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { RIVALS } from '../../sim/mirage/rivals.ts';
import { HULL_SIDES } from '../../sim/world/hulls.ts';
import { FLEET, fleetCar } from './rival-fleet.ts';

test('every rival on the grid has a car, and its model is shipped', () => {
  assert.equal(FLEET.length, RIVALS.grid.length);
  for (const { id, file } of FLEET) assert.ok(existsSync(`public/${file}`), id);
  assert.equal(fleetCar(99).id, 'strada');
});

test('the rivals are three different cars with their own paint, engine and tail lamps', () => {
  for (const key of ['id', 'file', 'engine'] as const) assert.equal(new Set(FLEET.map((car) => car[key])).size, FLEET.length, key);
  assert.equal(new Set(FLEET.map(({ paint }) => paint?.colour)).size, FLEET.length);
  for (const { id, tail } of FLEET) assert.ok(tail && tail.from[0] < tail.to[0] && tail.from[2] < -1.9 && tail.from[2] > -2.5, id);
});

test('every car in the fleet has its measured outline', () => {
  for (const { id } of FLEET) assert.ok(id in HULL_SIDES, `run tools/hulls.ts for ${id}`);
});
