import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createSharpener, SHARPEN } from './sharpen.ts';

test('a late picture starts as its average colour, sharpens without a jump and is then left alone', () => {
  const seen: number[] = [], sharpener = createSharpener((_, level) => seen.push(level)), texture = new THREE.Texture(), frame = 1 / 60;
  sharpener.begin(texture, 1024);
  assert.equal(seen[0], 10);
  for (let i = 0; i < SHARPEN.seconds / frame + 3; i++) sharpener.step(frame);
  const levels = seen.slice(0, -1), steps = levels.slice(1).map((level, i) => (levels[i] ?? level) - level);
  assert.ok(steps.every((step) => step > 0 && step < 0.25), String(Math.max(...steps)));
  assert.equal(seen.at(-1), SHARPEN.open);
  const count = seen.length;
  sharpener.step(frame);
  assert.equal(seen.length, count);
});
