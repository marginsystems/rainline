import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { filteredLeafAlpha } from './foliage-coverage.ts';

test('leaf coverage and the hard shadow mask share a cutoff independent of Three’s shadow alpha override', () => {
  const colour = filteredLeafAlpha(ShaderLib.standard.fragmentShader);
  const shadow = filteredLeafAlpha(ShaderLib.depth.fragmentShader, 0.42);
  const shading = 'float leafCutoff = alphaTest - softLeaf *';
  const masked = 'float leafCutoff = 0.4200 - softLeaf *';
  assert.ok(colour.includes(shading) && colour.includes('smoothstep(leafCutoff - halfWidth, leafCutoff + halfWidth'));
  assert.ok(shadow.includes(masked) && shadow.includes('if (diffuseColor.a < leafCutoff) discard'));
  assert.equal(shadow.includes('smoothstep(leafCutoff'), false);
  assert.equal(shadow.includes(shading), false);
});
