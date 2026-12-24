import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TURN } from '../../../sim/mirage/world.ts';
import { duskLamps, NIGHT } from './night.ts';
import { WEATHERING } from './weathering.ts';

const BAKED_AT = 1560;

test('street lamps are out in the last sun, wake while it goes down and burn fully all night', () => {
  assert.equal(duskLamps(TURN.nightFrom), 0);
  assert.equal(duskLamps(TURN.nightTo), 1);
  assert.equal(duskLamps(BAKED_AT), 1);
  let before = 0;
  for (let station: number = TURN.nightFrom; station <= TURN.nightTo; station++) {
    const now = duskLamps(station);
    assert.ok(now >= before && now - before < 0.03, `${station}`);
    before = now;
  }
});

test('the joints of the high rail lie where two pieces meet, clear of its pillars, and no lift line crosses rail or pillar head', () => {
  const { beam } = NIGHT, { lifts } = WEATHERING.cast, half = 0.85, away = (at: number, from: number, every: number): number => Math.abs((((at - from) / every + 0.5) % 1 + 1) % 1 - 0.5) * every;
  for (let post = 16; post < 600; post += beam.every) assert.ok(away(post, beam.from + beam.metres / 2, beam.metres) > half + 0.1, `${post}`);
  for (const [low, top] of [[beam.y - beam.depth / 2, beam.y + beam.depth / 2 + 0.14], [beam.y - 2.1, beam.y - 0.9]] as const) for (let y = low; y <= top; y += 0.01) assert.ok(away(y, lifts.from, lifts.every) > 0.02, y.toFixed(2));
});

test('the glass of a lamp that is out is grey and far darker than its light', () => {
  const { glass } = NIGHT.dusk;
  assert.ok(Math.max(...glass) - Math.min(...glass) < 0.05);
  for (const { colour } of [NIGHT.lamp, NIGHT.bulb]) assert.ok(Math.min(...colour) > Math.max(...glass) * 3);
});
