import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createLodFade, LOD_FADE, lodGlide, lodKeeps, lodNearWeight, lodNeeds, lodNoise, patchLodShader, type LodShader } from './lod-fade.ts';

const RANGE = { start: 100, end: 130 };

test('the near weight runs smoothly from one inside the band to zero beyond it', () => {
  assert.equal(lodNearWeight(40, RANGE), 1);
  assert.equal(lodNearWeight(100, RANGE), 1);
  assert.equal(lodNearWeight(115, RANGE), 0.5);
  assert.equal(lodNearWeight(130, RANGE), 0);
  assert.equal(lodNearWeight(400, RANGE), 0);
  let previous = 1;
  for (let d = 100; d <= 130; d += 0.5) {
    const weight = lodNearWeight(d, RANGE);
    assert.ok(weight <= previous);
    assert.ok(previous - weight < 0.04);
    previous = weight;
  }
});

test('a zero-width band switches at its start', () => {
  assert.equal(lodNearWeight(99, { start: 100, end: 100 }), 1);
  assert.equal(lodNearWeight(100, { start: 100, end: 100 }), 0);
});

test('every pixel is drawn by exactly one side at every weight', () => {
  for (let weight = 0; weight <= 1; weight += 0.125) {
    for (let x = 0; x < 16; x += 1) {
      for (let y = 0; y < 16; y += 1) {
        const noise = lodNoise(x, y);
        assert.notEqual(lodKeeps('near', weight, noise), lodKeeps('far', weight, noise));
      }
    }
  }
});

test('the dither covers pixels in proportion to the weight', () => {
  const size = 64;
  for (const weight of [0.25, 0.5, 0.75]) {
    let kept = 0;
    for (let x = 0; x < size; x += 1) for (let y = 0; y < size; y += 1) if (lodKeeps('near', weight, lodNoise(x, y))) kept += 1;
    assert.ok(Math.abs(kept / (size * size) - weight) < 0.03, `weight ${weight} kept ${kept / (size * size)}`);
  }
});

test('both sides are uploaded across the whole band', () => {
  assert.ok(lodNeeds('near', 99, RANGE) && !lodNeeds('far', 99, RANGE));
  assert.ok(lodNeeds('near', 100, RANGE) && lodNeeds('far', 100, RANGE));
  assert.ok(lodNeeds('near', 129.9, RANGE) && lodNeeds('far', 129.9, RANGE));
  assert.ok(!lodNeeds('near', 130, RANGE) && lodNeeds('far', 130, RANGE));
});

test('the shader patch adds the weight and the matching discard', () => {
  const fade = createLodFade(30, 130);
  const source = (): LodShader => ({
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
    fragmentShader: '#include <common>\nfloat earlier;\nvoid main() {\n#include <clipping_planes_fragment>\n}',
  });
  const near = source(), far = source(), classified = source();
  patchLodShader(near, 'near', fade);
  patchLodShader(far, 'far', fade);
  patchLodShader(classified, 'near', fade, true);
  assert.ok(near.fragmentShader.includes('float earlier;'));
  assert.ok(near.vertexShader.includes('vLodWeight = 1.0 -'));
  assert.equal(near.fragmentShader, far.fragmentShader);
  assert.equal(near.vertexShader, far.vertexShader);
  assert.ok(near.fragmentShader.includes('!= (uLodSide > 0.5)) discard'));
  assert.deepEqual(near.uniforms.uLodSide, { value: 1 });
  assert.deepEqual(far.uniforms.uLodSide, { value: 0 });
  assert.ok(!near.vertexShader.includes('attribute float lodClass'));
  assert.ok(classified.vertexShader.includes('attribute float lodClass'));
  assert.ok(classified.vertexShader.includes('mix(uLodEnds.x, uLodEnds.y, lodClass)'));
  assert.equal(near.uniforms.uLodEnds, fade.ends);
});

test('near and far share one program so warming either side warms both', () => {
  const fade = createLodFade(30, 130);
  const near = new THREE.MeshStandardMaterial(), far = new THREE.MeshStandardMaterial(), classified = new THREE.MeshStandardMaterial();
  for (const material of [near, far, classified]) material.customProgramCacheKey = () => 'earlier';
  fade.apply(near, 'near');
  fade.apply(far, 'far');
  fade.apply(classified, 'near', true);
  assert.equal(near.customProgramCacheKey(), 'earlier|lod');
  assert.equal(far.customProgramCacheKey(), 'earlier|lod');
  assert.equal(classified.customProgramCacheKey(), 'earlier|lod-classified');
  fade.follow(3, 4);
  fade.setEnds(60, 40);
  assert.deepEqual(fade.centre.value.toArray(), [3, 4]);
  assert.deepEqual(fade.ends.value.toArray(), [60, 40]);
});

test('the first ends are placed at once and later tier changes glide at a steady speed', () => {
  let seconds = 0;
  const fade = createLodFade(30, 0, () => seconds);
  fade.setEnds(205, 93);
  assert.deepEqual(fade.ends.value.toArray(), [205, 93]);
  assert.deepEqual([fade.extent.low.toArray(), fade.extent.high.toArray()], [[205, 93], [205, 93]]);
  seconds = 0.0625;
  fade.setEnds(180, 93);
  assert.deepEqual(fade.ends.value.toArray(), [203.75, 93]);
  assert.deepEqual([fade.extent.low.toArray(), fade.extent.high.toArray()], [[180, 93], [203.75, 93]]);
  seconds = 0.125;
  fade.setEnds(180, 93);
  assert.equal(fade.ends.value.x, 202.5);
  assert.deepEqual(fade.extent.high.toArray(), [202.5, 93]);
  seconds = 5;
  fade.setEnds(180, 93);
  assert.equal(fade.ends.value.x, 202.5 - LOD_FADE.maxGlideSeconds * LOD_FADE.glideMetresPerSecond);
  for (let frame = 0; frame < 100; frame += 1) {
    seconds += 0.0625;
    fade.setEnds(180, 93);
  }
  assert.deepEqual(fade.ends.value.toArray(), [180, 93]);
  assert.deepEqual([fade.extent.low.toArray(), fade.extent.high.toArray()], [[180, 93], [180, 93]]);
});

test('a tier change during a glide turns it around from where it stands', () => {
  let seconds = 0;
  const fade = createLodFade(20, 0, () => seconds);
  fade.setEnds(122);
  seconds = 0.0625;
  fade.setEnds(102);
  assert.equal(fade.ends.value.x, 120.75);
  seconds = 0.125;
  fade.setEnds(102);
  assert.equal(fade.ends.value.x, 119.5);
  seconds = 0.1875;
  fade.setEnds(122);
  assert.equal(fade.ends.value.x, 120.75);
  assert.deepEqual([fade.extent.low.x, fade.extent.high.x], [120.75, 122]);
});

test('a glide moves no farther than the target', () => {
  assert.equal(lodGlide(100, 110, 4), 104);
  assert.equal(lodGlide(100, 110, 40), 110);
  assert.equal(lodGlide(110, 100, 40), 100);
  assert.equal(lodGlide(100, 100, 4), 100);
});
