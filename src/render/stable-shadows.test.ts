import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderChunk } from 'three';
import { CLOSE_SHADOW, CLOSE_VIEW } from './close-shadow.ts';
import { SHADOW_COVER, stableShadowReceivers } from './stable-shadows.ts';

test('2D PCF samples stay fixed in shadow space and fade at the map edge', () => {
  const before = ShaderChunk.shadowmap_pars_fragment;
  const after = stableShadowReceivers(before);
  const nextFilter = '#elif defined( SHADOWMAP_TYPE_VSM )';
  const pcf = after.slice(after.indexOf('float getShadow( sampler2DShadow'), after.indexOf(nextFilter));
  assert.ok(!pcf.includes('gl_FragCoord'));
  assert.ok(pcf.includes(`float cover = ${SHADOW_COVER}(`) && pcf.includes('mix( 1.0, open, shadowIntensity )'));
  assert.ok(pcf.includes(`${CLOSE_VIEW}[ i ]`) && pcf.includes(`i < ${CLOSE_SHADOW.views}`));
  assert.ok(after.indexOf(`float ${SHADOW_COVER}(`) < after.indexOf('float getShadow( sampler2DShadow'));
  assert.equal(after.slice(after.indexOf(nextFilter)), before.slice(before.indexOf(nextFilter)));
  assert.equal(stableShadowReceivers(after), after);
  assert.throws(() => stableShadowReceivers('void main() {}'));
});
