import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CameraShutter, SHUTTER } from './camera-shutter.ts';
import { createLensShader } from './lens-pass.ts';
import { MOTION_FRAGMENT, OWN_CAR, PixelMotionPass } from './pixel-motion.ts';

test('every pixel gets its motion once a frame, in a picture as large as the frame that no other pass swaps away', () => {
  const pass = new PixelMotionPass(), drawn: unknown[][] = [], renderer: THREE.WebGLRenderer = Object.create(THREE.WebGLRenderer.prototype);
  let target: THREE.WebGLRenderTarget | null = null;
  Object.assign(renderer, { setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next; }, render: () => { drawn.push([target?.texture, target?.width, target?.height]); } });
  pass.setSize(320, 180);
  pass.render(renderer);
  assert.deepEqual(drawn, [[pass.texture, 320, 180]]);
  assert.equal(pass.needsSwap, false);
});

test('the blur reads whole pixels of that picture, never a mix of two', () => {
  const { texture } = new PixelMotionPass();
  assert.deepEqual([texture.minFilter, texture.magFilter, texture.type], [THREE.NearestFilter, THREE.NearestFilter, THREE.HalfFloatType]);
  assert.ok(OWN_CAR < 0 && MOTION_FRAGMENT.includes(`insideVehicle(vUv, depth) ? ${OWN_CAR.toFixed(1)} : sceneDistance(depth)`));
});

test('the lens and the motion picture follow the same shutter, cars and depth', () => {
  const depth = new THREE.DepthTexture(4, 4), motion = new PixelMotionPass(undefined, depth, 0.5, 900), { uniforms } = createLensShader(undefined, motion);
  assert.equal(uniforms['uMotion']?.value, motion.texture);
  for (const [name, uniform] of Object.entries(motion.uniforms)) assert.equal(uniforms[name], uniform, name);
  assert.equal(uniforms['uHeatDepth']?.value, depth);
  assert.deepEqual(uniforms['uHeatClip']?.value.toArray(), [0.5, 900]);
});

test('the player and every followed car are cut out along their own tyres', () => {
  assert.ok(MOTION_FRAGMENT.includes('uTreads) || exhaustFire(place);') && MOTION_FRAGMENT.includes('uMoverSizes[i].w, uMoverTreads[i])) return i;'));
  const shutter = new CameraShutter(), { uniforms } = new PixelMotionPass(shutter);
  assert.equal(uniforms['uTreads']?.value, shutter.treads);
  assert.equal(uniforms['uMoverTreads']?.value, shutter.moverTreads);
});

test('two trails of the same length stay the same length once stored, so rounding never picks a longer one', () => {
  const stored = (value: number): number => THREE.DataUtils.fromHalfFloat(THREE.DataUtils.toHalfFloat(value)), longest = 2160 * SHUTTER.maxScreenHeights;
  let least = Infinity, most = 0;
  for (let step = 0; step < 4000; step++) {
    const turn = step * 0.0123, length = Math.hypot(stored(longest * Math.cos(turn)), stored(longest * Math.sin(turn)));
    least = Math.min(least, length);
    most = Math.max(most, length);
  }
  assert.ok(most > least && most < least * SHUTTER.longerTrail, `${least} ${most}`);
  assert.ok(createLensShader().fragmentShader.includes(`pixels > most * ${SHUTTER.longerTrail} &&`));
});
