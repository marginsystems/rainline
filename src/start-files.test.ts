import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { test } from 'node:test';
import { START_FILES } from './start-files.ts';

const KILOBYTE = 1024, TOLERANCE = 0.2;

test('every file asked for at the start exists once, about as large as the loading bar expects', () => {
  const wrong = START_FILES.filter(([url, size]) => {
    const real = statSync(new URL(`../public/${url}`, import.meta.url)).size / KILOBYTE;
    return Math.abs(real - size) > Math.max(1, real * TOLERANCE);
  });
  assert.deepEqual(wrong, []);
  assert.equal(new Set(START_FILES.map(([url]) => url)).size, START_FILES.length);
});
