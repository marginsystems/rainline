import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { RIVALS } from '../../sim/mirage/rivals.ts';
import { HULL_SIDES } from '../../sim/world/hulls.ts';
import { LIVERIES } from './car-livery.ts';
import { MARK_CELLS } from './car-marks.ts';
import { FLEET, fleetCar, START_NUMBER } from './rival-fleet.ts';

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

test('one rival wears a race wrap with a number of its own, in the paint it is sprayed with, and the wrap costs no pattern', () => {
  const wrapped = FLEET.filter(({ paint }) => paint?.wrap), [car] = wrapped, wrap = car?.paint?.wrap;
  assert.ok(wrapped.length === 1 && car?.id === 'ponente' && wrap);
  assert.notEqual(START_NUMBER, MARK_CELLS.number.text);
  assert.deepEqual([wrap.inks[0].colour, wrap.inks[0].metalness, wrap.inks[0].roughness], [car.paint?.colour, car.paint?.metalness, car.paint?.roughness]);
  assert.equal(wrap.layers.length, 0);
  assert.ok(wrap.marks.some(({ mark, face }) => mark === 'number' && face === 'side') && wrap.marks.some(({ mark, face }) => mark === 'number' && face === 'deck'));
  assert.ok(!Object.values(LIVERIES).includes(wrap), 'the wrap of a rival is not on sale to the player');
});

test('every car in the fleet has its measured outline', () => {
  for (const { id } of FLEET) assert.ok(id in HULL_SIDES, `run tools/hulls.ts for ${id}`);
});
