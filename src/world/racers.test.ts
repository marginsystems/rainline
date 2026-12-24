import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RACE } from '../../sim/mirage/race-end.ts';
import { CAR_PAINTS } from './car-model.ts';
import { playerRacer, rivalRacer } from './racers.ts';
import { FLEET } from './rival-fleet.ts';

test('in the results every rival has its own name and the colour of its paint', () => {
  const racers = FLEET.map((_, seat) => rivalRacer(seat));
  assert.equal(new Set(racers.map(({ name }) => name)).size, FLEET.length);
  assert.equal(new Set(racers.map(({ swatch }) => swatch)).size, FLEET.length);
  for (const { name, swatch, mine } of racers) assert.ok(/^[A-Z][a-z]+$/.test(name) && /^#[0-9a-f]{6}$/.test(swatch) && !mine, `${name} ${swatch}`);
});

test('the player is "You" in the paint that was chosen', () => {
  for (const { id, swatch } of CAR_PAINTS) assert.deepEqual(playerRacer(id), { seat: RACE.player, name: 'You', swatch, mine: true });
});
