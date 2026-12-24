import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAMPS } from './finish.ts';
import { lampBeside, STREET_TREES, treeStations } from './street-trees.ts';

test('every street tree is lit by the lamp that stands nearest to it', () => {
  const { from, to, every } = STREET_TREES.promenade, promenade = Array.from({ length: Math.ceil((to - from) / every) }, (_, i) => from + i * every);
  for (const station of [...treeStations(), ...promenade]) {
    const lamp = lampBeside(station);
    assert.equal((lamp - LAMPS.streetFrom) % LAMPS.streetSpacing, 0);
    assert.ok(Math.abs(lamp - station) <= LAMPS.streetSpacing / 2, `${station} ${lamp}`);
  }
});

test('at night a crown gets little light from the sky and warm light from the street', () => {
  const { dark, lamp } = STREET_TREES, [red, green, blue] = lamp.colour;
  assert.ok(dark.sky < 0.35);
  assert.ok(red > green && green > blue);
  assert.ok(lamp.gain > 1);
});

test('a crown darkens together with the evening around it, not in the moment the tree comes out of the ground', () => {
  const [from, to] = STREET_TREES.dark.falls;
  assert.ok(from > 0.25 && to === 1);
});
