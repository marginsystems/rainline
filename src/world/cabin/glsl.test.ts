import assert from 'node:assert/strict';
import { test } from 'node:test';
import { glsl, pair, swap, vector } from './glsl.ts';

test('numbers are written the way a shader reads them', () => {
  assert.equal(glsl(2), '2.0');
  assert.equal(glsl(0.1234567), '0.123457');
  assert.equal(vector([1, 0.5, -2]), 'vec3(1.0, 0.5, -2.0)');
  assert.equal(pair([0, 0.25]), '0.0, 0.25');
});

test('a missing place in a shader is an error, not a silent miss', () => {
  assert.equal(swap('a b c', 'b', '$&'), 'a $& c');
  assert.throws(() => swap('a b c', 'd', 'e'), /no d/);
});
