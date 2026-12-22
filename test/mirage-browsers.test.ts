import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BAKED } from '../src/world/mirage/baked.ts';

const WOBBLE = 4e-15, STEPS = 7;
const ROUNDED = ['sin', 'cos', 'tan', 'atan2', 'pow', 'exp', 'log', 'hypot'] as const;

test('a browser whose maths rounds differently builds the course the light was baked for', async () => {
  let turn = 0;
  for (const name of ROUNDED) {
    const exact: (...values: number[]) => number = Reflect.get(Math, name);
    Reflect.set(Math, name, (...values: number[]): number => {
      turn = (turn + 3) % STEPS;
      return exact(...values) * (1 + WOBBLE * (turn / (STEPS - 1) - 0.5));
    });
  }
  const { BAKE_PLAN } = await import('../tools/mirage-plan.ts'), file = readFileSync(`public/${BAKED.file}`);
  assert.equal(file.readUInt32BE(4), BAKE_PLAN.counts.length);
});
