import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BAKED, readSignature } from '../src/world/mirage/baked.ts';
import { BAKE_PLAN } from '../tools/mirage-plan.ts';

const TOLERANCE = 1e-9;

test('the baked light of Mirage Coast belongs to the scene as it is now', () => {
  const file = readFileSync(`public/${BAKED.file}`), buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  assert.equal(buffer.byteLength, BAKED.header + BAKE_PLAN.counts.length * BAKED.channels);
  const baked = readSignature(buffer), now = BAKE_PLAN.plan.signature;
  assert.equal(now.length, BAKED.signature.values);
  now.forEach((value, i) => assert.ok(Math.abs(value - (baked[i] ?? 0)) <= Math.max(1, Math.abs(value)) * TOLERANCE, `part ${i} changed, bake again (see README): ${baked[i]} to ${value}`));
});
