import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { DEBRIS, Debris } from './debris.ts';

test('debris settles on the ground, expires old pieces while keeping newer ones, and clears cleanly', () => {
  const debris = new Debris();
  const red = new THREE.Color(0xff0000);
  const blue = new THREE.Color(0x0000ff);
  debris.spawn(0, 0.5, 0, 1, 0, 8, 4, [red]);
  assert.equal(debris.count, 4);
  assert.equal(debris.object.count, 4);

  for (let i = 0; i < 60; i++) debris.update(0.1);
  assert.equal(debris.count, 4);

  debris.spawn(2, 0.5, 0, 0, 1, 6, 3, [blue]);
  assert.equal(debris.count, 7);

  for (let i = 0; i < 110; i++) debris.update(0.1);
  assert.equal(debris.count, 3);
  assert.equal(debris.object.count, 3);
  const kept = new THREE.Color();
  debris.object.getColorAt(0, kept);
  assert.ok(kept.b > 0.9 && kept.r < 0.1, `expected compacted blue debris, got ${kept.getHexString()}`);

  debris.clear();
  for (let i = 0; i < 20; i++) debris.update(DEBRIS.clearSeconds / 10);
  assert.equal(debris.count, 0);
  assert.equal(debris.object.count, 0);
});
