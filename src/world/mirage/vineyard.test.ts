import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createMirageUniforms } from './finish.ts';
import { LAND } from './ground-plan.ts';
import { buildVineyard, EARTH_GLSL, terraceProfile, VINEYARD } from './vineyard.ts';

test('the earth is painted in the shader, so the stored light still sees a white wall of the same shape', () => {
  const { material, geometry } = buildVineyard(buildTrack(MIRAGE_COAST), { ground: {} }, createMirageUniforms());
  assert.ok(material instanceof THREE.MeshStandardMaterial);
  assert.deepEqual(material.color.toArray(), [1, 1, 1]);
  assert.ok(!geometry.hasAttribute('color'));
  for (const station of [LAND.terracesFrom, 180, LAND.terracesTo]) assert.equal(terraceProfile(station).length, 2 + VINEYARD.steps * (VINEYARD.face.length + VINEYARD.tread.length));
});

test('the earth between the rows is brown, damp or dusty', () => {
  const { damp, dusty } = VINEYARD.earth;
  for (const [red, green, blue] of [damp, dusty]) assert.ok(red > green && green > blue);
  assert.ok(damp[0] < dusty[0]);
});

test('the fine streaks in the earth fade out before they are finer than a pixel', () => {
  assert.match(EARTH_GLSL, /earthFine = 1\.0 - smoothstep\(0\.25, 1\.0, fwidth\(vMirage\.x\) \/ 0\.55\)/);
  assert.ok(EARTH_GLSL.includes('mix(0.5, earthStreak, earthFine)'));
});

test('weeds between the rows are dry green, thin on the walls, and fade out before they are finer than a pixel', () => {
  const { colour: [red, green, blue], share, wall, metres } = VINEYARD.weeds;
  assert.ok(red < green * 1.1 && blue < green * 0.6 && share < 0.8 && wall < 1);
  assert.ok(EARTH_GLSL.includes(`fwidth(vMirage.x) / ${metres[1]}`));
});

test('steps and walls of the terraces are nearly one brown, so the hill is no pattern of stripes', () => {
  const { foot, tread } = VINEYARD.earth;
  assert.ok(tread < foot && foot < 1 && foot / tread < 1.2, 'the steps lie in the shade of the vines');
});
