import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLEET_LOOK, lightbarPhase } from './fleet-view.ts';

const sample = (offset: number): number[] => Array.from({ length: 1000 }, (_, k) => lightbarPhase(k / 1000, offset));

test('lightbar flashes red then blue each cycle', () => {
  const values = sample(0);
  const half = values.length / 2;
  assert.ok(values.slice(0, half).some((v) => v > 0));
  assert.ok(values.slice(0, half).every((v) => v >= 0));
  assert.ok(values.slice(half).some((v) => v < 0));
  assert.ok(values.slice(half).every((v) => v <= 0));
});

test('lightbar fires the configured pulse count with gaps', () => {
  const values = sample(0).slice(0, 500);
  let pulses = 0;
  for (let k = 0; k < values.length; k++) if ((values[k] ?? 0) > 0 && (values[k - 1] ?? 0) === 0) pulses++;
  assert.equal(pulses, FLEET_LOOK.flashCount);
});

test('lightbar offset desynchronises cars and negative seconds stay valid', () => {
  assert.notDeepEqual(sample(0), sample(FLEET_LOOK.flashOffsetStep));
  assert.ok(Math.abs(lightbarPhase(-3.02, 0)) <= 1);
});
