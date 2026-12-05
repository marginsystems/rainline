import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLOR_ONLY_RESOLVE, PlanarReflection, REFLECTION_MSAA_SAMPLES } from './reflection.ts';

test('the multisampled reflection resolves only its colour, because nothing reads its depth', () => {
  const reflection = new PlanarReflection();
  assert.equal(reflection.target.samples, REFLECTION_MSAA_SAMPLES);
  assert.equal(reflection.target.resolveDepthBuffer, false);
  assert.equal(reflection.target.resolveStencilBuffer, false);
  assert.equal(reflection.target.depthBuffer, true);
});
