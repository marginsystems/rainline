import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEdgeAntialias, hdrSampleCounts, supportedSamples } from './antialias.ts';

test('MSAA uses sample counts supported by both HDR colour and depth', () => {
  const gl: Parameters<typeof hdrSampleCounts>[0] = {
    RENDERBUFFER: 0x8d41,
    SAMPLES: 0x80a9,
    RGBA16F: 0x881a,
    DEPTH_COMPONENT24: 0x81a6,
    getInternalformatParameter(target: number, format: number, parameter: number): Int32Array {
      assert.equal(target, gl.RENDERBUFFER);
      assert.equal(parameter, gl.SAMPLES);
      return Int32Array.from(format === gl.RGBA16F ? [8, 4, 2] : [4, 2]);
    },
  };
  const samples = hdrSampleCounts(gl);
  assert.deepEqual(samples, [4, 2]);
  assert.equal(supportedSamples(8, samples), 4);
  assert.equal(supportedSamples(2, samples), 2);
  assert.equal(supportedSamples(0, samples), 0);
  assert.equal(supportedSamples(4, []), 0);
});

test('the post edge pass follows the compositor pixel dimensions through resizes', () => {
  const pass = createEdgeAntialias();
  pass.setSize(1920, 1080);
  assert.deepEqual(pass.uniforms.resolution?.value.toArray(), [1 / 1920, 1 / 1080]);
  pass.setSize(760, 460);
  assert.deepEqual(pass.uniforms.resolution?.value.toArray(), [1 / 760, 1 / 460]);
  pass.dispose();
});
