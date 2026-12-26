import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breezeOf, offShore, SEA_WEATHER, seaWeather, swirls } from './sea-weather.ts';
import { WATER } from './water.ts';

const size = 64;

test('the patches of wind repeat without a seam and are even on the whole', () => {
  const field = swirls(SEA_WEATHER.broad, WATER.windAngle, size), at = (row: number, column: number): number => field[(row + size) % size * size + (column + size) % size] ?? 0;
  let inside = 0, seam = 0, mean = 0, square = 0;
  for (let i = 0; i < size; i++) {
    seam = Math.max(seam, Math.abs(at(i, 0) - at(i, -1)), Math.abs(at(0, i) - at(-1, i)));
    for (let k = 1; k < size; k++) inside = Math.max(inside, Math.abs(at(i, k) - at(i, k - 1)), Math.abs(at(k, i) - at(k - 1, i)));
  }
  for (const value of field) {
    mean += value / field.length;
    square += value * value / field.length;
  }
  assert.ok(seam <= inside * 1.05, `${seam} ${inside}`);
  assert.ok(Math.abs(mean) < 0.02 && Math.abs(square - 1) < 0.01, `${mean} ${square}`);
});

test('most of the sea is ruffled, large parts are calm, and slicks run through both', () => {
  const pixels = seaWeather(WATER.windAngle, 128), force = Array.from({ length: 128 * 128 }, (_, i) => (pixels[i * 4] ?? 0) / 255), share = (test: (value: number) => boolean): number => force.filter(test).length / force.length;
  assert.ok(share((value) => value > 0.75) > 0.25 && share((value) => value < 0.35) > 0.2, `${share((value) => value > 0.75)} ${share((value) => value < 0.35)}`);
  assert.ok(breezeOf(2, 1, 0) > 0.95 && breezeOf(-2, 1, 0) < 0.2 && breezeOf(2, 0, 0) < 0.2);
  for (const swirl of [SEA_WEATHER.broad, SEA_WEATHER.lines, SEA_WEATHER.fine]) assert.ok(SEA_WEATHER.metres / swirl.reach[1] > 4 * SEA_WEATHER.metres / SEA_WEATHER.size, 'a patch is wider than four dots of its picture');
});

test('the way to the shore grows metre by metre from the last dry place', () => {
  const depths = new Uint8Array(size * size).fill(200), cell = 4;
  for (let row = 0; row < size; row++) depths[row * size] = 0;
  const away = offShore(depths, size, cell), metres = (row: number, column: number): number => (away[row * size + column] ?? 0) / 255 * SEA_WEATHER.shore;
  for (let column = 0; column < SEA_WEATHER.shore / cell; column++) assert.ok(Math.abs(metres(20, column) - column * cell) < 0.3, String(column));
  assert.equal(away[20 * size + size - 1], 255);
  assert.ok(offShore(new Uint8Array(size * size).fill(9), size, cell).every((value) => value === 255));
});
