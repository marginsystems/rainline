import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RENDER } from '../../render/stage.ts';
import { speedIn } from '../../units.ts';
import { engineSpeed, GAUGES, shiftLamp, speedDigits } from './gauges.ts';

test('the speed is written with as many figures as it has', () => {
  assert.deepEqual(speedDigits(0), [0, 0, 0, 1]);
  assert.deepEqual(speedDigits(7.4), [7, 0, 0, 1]);
  assert.deepEqual(speedDigits(86), [8, 6, 0, 2]);
  assert.deepEqual(speedDigits(speedIn('mph', 257.5)), [1, 6, 0, 3]);
  assert.deepEqual(speedDigits(-3), [0, 0, 0, 1]);
});

test('the engine idles above zero and never passes its most', () => {
  assert.equal(engineSpeed(0), GAUGES.rpm.idle);
  assert.equal(engineSpeed(1), GAUGES.rpm.most);
  assert.equal(engineSpeed(4), GAUGES.rpm.most);
});

test('the shift lamps light one pair after another, from the ends to the middle', () => {
  for (let rpm = 0; rpm <= 1; rpm += 0.01) {
    const lit = [0, 1, 2, 3].map((lamp) => shiftLamp(lamp, rpm));
    lit.forEach((share, i) => assert.ok(i === 0 || share <= (lit[i - 1] ?? 0)));
  }
  assert.equal(shiftLamp(0, 0.3), 0);
  assert.equal(shiftLamp(3, 1), 1);
});

test('the figures and the course stay under the bloom, so they are sharp by day and by night', () => {
  const light = ([red, green, blue]: readonly [number, number, number]): number => 0.2126 * red + 0.7152 * green + 0.0722 * blue, white = [1, 1, 1] as const;
  for (const { day, night, colour } of [GAUGES.figures, GAUGES.face, { ...GAUGES.screen, colour: white }]) assert.ok(Math.max(day, night) * light(colour) < RENDER.bloomThreshold);
});
