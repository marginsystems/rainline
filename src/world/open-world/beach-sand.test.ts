import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { BEACH_SAND, BEACH_SAND_COMMON, TRAMPLED_NORMAL_FRAGMENT } from './beach-sand.ts';

test('the trodden scan blends into the stock normal chunk', () => {
  assert.notEqual(TRAMPLED_NORMAL_FRAGMENT, THREE.ShaderChunk.normal_fragment_maps);
  assert.match(TRAMPLED_NORMAL_FRAGMENT, /sandTrampleNormal\( texture2D\( normalMap, vNormalMapUv \)/);
});

test('the sand shader carries every tuned number and no placeholders', () => {
  assert.doesNotMatch(BEACH_SAND_COMMON, /undefined|NaN/);
  assert.match(BEACH_SAND_COMMON, new RegExp(`/ ${BEACH_SAND.trampleMetres}\\.0`));
  assert.match(BEACH_SAND_COMMON, /textureLod\(uTrampleColour/);
});

test('footprints fade out on the damp sand and stay inside sensible ranges', () => {
  assert.ok(BEACH_SAND.patch[0] < BEACH_SAND.patch[1]);
  assert.ok(BEACH_SAND.dryEdge[0] < BEACH_SAND.dryEdge[1] && BEACH_SAND.dryEdge[1] < 0.87);
  assert.ok(BEACH_SAND.shadeRange[0] < 1 && BEACH_SAND.shadeRange[1] > 1);
  assert.ok(BEACH_SAND.share > 0 && BEACH_SAND.share <= 1);
});

test('the scanned maps ship with the game', () => {
  for (const url of [BEACH_SAND.colourUrl, BEACH_SAND.normalUrl]) assert.ok(existsSync(`public/${url}`), url);
});
