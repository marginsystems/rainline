import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRandom } from './random.ts';
import { grimeSheet, grimeTexture, RIG_GRIME, tiledNoise } from './rig-grime.ts';

const { size } = RIG_GRIME;

test('the noise repeats without a seam and uses its whole range', () => {
  const field = tiledNoise(seededRandom(3), size, RIG_GRIME.clouds), at = (x: number, y: number): number => field[(y % size) * size + x % size] ?? 0;
  assert.ok(field.every((value) => value >= 0 && value <= 1) && Math.min(...field) === 0 && Math.max(...field) === 1);
  const inside = Math.max(...Array.from({ length: size }, (_, y) => Math.abs(at(101, y) - at(100, y)))), seam = Math.max(...Array.from({ length: size }, (_, y) => Math.abs(at(size, y) - at(size - 1, y))));
  assert.ok(seam < inside * 2 + 0.02, `${seam} ${inside}`);
});

test('the streaks run down, and the waves tilt both ways alike', () => {
  const data = grimeSheet(), value = (x: number, y: number, part: number): number => data[(y * size + x) * 4 + part] ?? 0;
  let across = 0, down = 0;
  const mean = [0, 0];
  for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
    across += Math.abs(value(x + 1, y, 1) - value(x, y, 1));
    down += Math.abs(value(x, y + 1, 1) - value(x, y, 1));
    mean[0] = (mean[0] ?? 0) + value(x, y, 2) / size ** 2;
    mean[1] = (mean[1] ?? 0) + value(x, y, 3) / size ** 2;
  }
  assert.ok(across > down * 4, `${across} ${down}`);
  for (const tilt of mean) assert.ok(Math.abs(tilt - 128) < 3, String(tilt));
});

test('one sheet serves every vehicle', () => {
  assert.equal(grimeTexture(), grimeTexture());
  assert.equal(grimeTexture().image.width, size);
});
