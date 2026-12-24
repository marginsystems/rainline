import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SOURCE = readFileSync(new URL('./flora.ts', import.meta.url), 'utf8');

test('a leaf smaller than a pixel cannot flash, because what its corners send is held between 0 and 1', () => {
  assert.ok(SOURCE.includes('vec3 leafSent = clamp(vLeaf.xyz, 0.0, 1.0);'));
  assert.deepEqual(SOURCE.match(/vLeaf\.[xyz]+/g), ['vLeaf.xyz']);
  assert.ok(SOURCE.includes('* leafSent.z * leafSent.y;'));
});
