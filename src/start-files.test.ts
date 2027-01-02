import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { test } from 'node:test';
import { START_FILES, startFiles } from './start-files.ts';

const KILOBYTE = 1024, TOLERANCE = 0.2;

test('every file asked for at the start exists once, about as large as the loading bar expects', () => {
  const wrong = START_FILES.filter(([url, size]) => {
    const real = statSync(new URL(`../public/${url}`, import.meta.url)).size / KILOBYTE;
    return Math.abs(real - size) > Math.max(1, real * TOLERANCE);
  });
  assert.deepEqual(wrong, []);
  assert.equal(new Set(START_FILES.map(([url]) => url)).size, START_FILES.length);
  assert.ok(!START_FILES.some(([url]) => url === 'mirage/fold-light.bin'));
});

test('only fetch the cars in the opening field, including mixed capture settings', () => {
  const files = (traffic: boolean, rivals: boolean): string[] => startFiles({ traffic, rivals }).map(([file]) => file);
  const trial = files(false, false), race = files(true, true);
  assert.deepEqual(race, START_FILES.map(([file]) => file));
  assert.ok(trial.includes('models/strada.glb'));
  assert.ok(trial.includes('models/traffic/van.glb'));
  assert.ok(trial.every((file) => !file.startsWith('models/rival-')));
  for (const [traffic, rivals] of [[true, false], [false, true]] as const) {
    const field = files(traffic, rivals);
    assert.equal(field.includes('models/traffic/bus.glb'), traffic);
    assert.equal(field.includes('models/rival-ostro.bin'), rivals);
    assert.ok(trial.every((file) => field.includes(file)));
  }
});
