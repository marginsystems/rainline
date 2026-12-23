import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handOver, MIRAGE_SKY, skiesAt } from './sky.ts';

test('the sun is out while it hands over to the moon, so no shadow turns in a lit frame', () => {
  assert.equal(handOver(MIRAGE_SKY.nightTurn), 0);
  assert.equal(handOver(0), 1);
  assert.equal(handOver(1), 1);
  for (let night = 0; night < 1; night += 0.008) assert.ok(Math.abs(handOver(night + 0.008) - handOver(night)) < 0.05, String(night));
});

test('the sky in reflections turns from one light into the next in small steps', () => {
  const light = { day: [1, 0, 0], dusk: [0, 1, 0], night: [0, 0, 1] } as const, step = 1 / 132;
  const shown = (night: number, dusk: number): number[] => {
    const { from, to, share } = skiesAt(night, dusk);
    return light[from].map((part, i) => part + ((light[to][i] ?? 0) - part) * share);
  };
  const walk: (readonly [number, number])[] = [];
  for (let dusk = 0; dusk < 1; dusk += step) walk.push([0, dusk]);
  for (let night = 0; night < 1; night += step) walk.push([night, 1]);
  for (let dusk = 1; dusk > 0; dusk -= step) walk.push([1, dusk]);
  for (let night = 1; night > 0; night -= step) walk.push([night, 0]);
  walk.push([0, 0]);
  let before = shown(0, 0);
  for (const [night, dusk] of walk) {
    const now = shown(night, dusk);
    for (const [i, part] of now.entries()) assert.ok(Math.abs(part - (before[i] ?? 0)) < 0.04, `${night} ${dusk}: ${before} to ${now}`);
    before = now;
  }
  assert.deepEqual([shown(0, 0), shown(0, 1), shown(1, 1), shown(1, 0)], [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 1]]);
});
