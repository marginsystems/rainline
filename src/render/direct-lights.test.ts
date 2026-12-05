import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { skipUnlitDirectLights } from './direct-lights.ts';

const DIRECT_CALLS = /RE_Direct\( directLight,/g;
const GUARDED_CALLS = /if \( directLight\.visible \) RE_Direct\( directLight,/g;

test('every direct light call in the lights chunk is skipped when the light adds nothing', () => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const calls = chunk.match(DIRECT_CALLS)?.length ?? 0;
  assert.ok(calls >= 4);
  const guarded = skipUnlitDirectLights(chunk);
  assert.equal(guarded.match(GUARDED_CALLS)?.length ?? 0, calls);
  assert.equal(guarded.match(DIRECT_CALLS)?.length ?? 0, calls);
});

test('guarding the lights chunk twice changes nothing', () => {
  const once = skipUnlitDirectLights(THREE.ShaderChunk.lights_fragment_begin);
  assert.equal(skipUnlitDirectLights(once), once);
});
