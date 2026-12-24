import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAMPS } from './finish.ts';
import { lampPool, STREET_LIGHT, streetLight } from './street-light.ts';

const WHOLE = /(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g, { wall, lamp, shop } = STREET_LIGHT;

test('every street lamp leaves a pool on the wall behind it, with a darker stretch before the next one', () => {
  for (const high of [2, 4, 6]) {
    assert.ok(lampPool(0, high) > lampPool(LAMPS.streetSpacing / 2, high) * 1.6, `${high} m`);
    for (let along = 0; along < LAMPS.streetSpacing / 2; along++) assert.ok(lampPool(along, high) >= lampPool(along + 1, high));
  }
});

test('the wall is bright at the street and dark on its upper floors', () => {
  for (const along of [0, 6, 13]) {
    assert.ok(lampPool(along, 6) > lampPool(along, 15) * 5, `${along} m`);
    assert.ok(lampPool(along, lamp.height + 2) < lampPool(along, lamp.height - 3) * 0.35, 'a lantern throws its light down');
  }
  assert.ok(wall.high.every((part, i) => part <= (wall.low[i] ?? 1) + 0.05) && wall.climb[0] < lamp.height && wall.climb[1] > lamp.height);
  assert.ok(lamp.above < 0.2 && lamp.under < 0.5);
});

test('light from a shop climbs a wall for a few metres and reaches the underside of a balcony', () => {
  const left = (high: number, fall: number): number => Math.exp(-Math.max(high - shop.top, 0) / fall);
  assert.ok(left(8.5, shop.fall) < 0.1 && left(8.5, shop.rise) * shop.under > 0.7);
  assert.ok(shop.over < 0.3, 'the top of a slab gets no light from below');
});

test('lamp light and shop light are warm, not orange, and their shader has no whole number in it', () => {
  for (const [red, green, blue] of [lamp.colour, shop.colour]) assert.ok(red > green && green > blue && green > 0.65 && blue > 0.35);
  const text = streetLight('step(0.2, vTag.z)', 'vSeat');
  assert.deepEqual(text.match(WHOLE) ?? [], []);
  assert.match(text, /darkShare \* step\(0\.2, vTag\.z\)/);
});
