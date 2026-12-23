import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAY_SKY, viewTurn, visibleSun } from './day-sky.ts';

const ways = [[0.6, 0.4, 0.69], [-0.8, 0.3, 0.52], [0.1, 0.5, -0.86]] as const;

test('the sun in the picture stands over the sun that lights the coast', () => {
  for (const way of ways) {
    const seen = visibleSun(way);
    assert.ok(Math.abs(seen.length() - 1) < 1e-6);
    assert.ok(Math.abs(Math.atan2(seen.z, seen.x) - Math.atan2(way[2], way[0])) < 1e-6);
    assert.ok(Math.abs(Math.asin(seen.y) * 180 / Math.PI - DAY_SKY.sunHigh) < 1e-6);
  }
});

test('the photo is turned so its own sun lands there', () => {
  for (const way of ways) {
    const across = Math.atan2(way[2], way[0]) / (Math.PI * 2) + 0.5 + viewTurn(way);
    assert.ok(Math.abs(across - Math.floor(across) - DAY_SKY.sunAt) < 1e-6);
  }
});
