import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { CameraShutter, SHUTTER } from './camera-shutter.ts';
import { createLensShader } from './lens-pass.ts';
import { HELD, HOLDS_SHAPE, MOTION_FRAGMENT, OWN_CAR, OWN_FIRE, PixelMotionPass } from './pixel-motion.ts';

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
  assert.ok(OWN_FIRE < OWN_CAR && MOTION_FRAGMENT.includes(`exhaustFire(vehiclePlace(vUv, depth)) ? ${OWN_FIRE.toFixed(1)} : insideVehicle(`));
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

test('a car beside you keeps a short trail of its own, and its wheels still turn', () => {
  const shutter = new CameraShutter(), { uniforms } = new PixelMotionPass(shutter);
  assert.equal(uniforms['uMoverCalm']?.value, shutter.moverCalm);
  assert.equal(uniforms['uMoverWheels']?.value, shutter.moverWheels);
  assert.ok(MOTION_FRAGMENT.includes('calmTrail(trailFrom(uMoverPreviousClip[car] * clip, uv), calm.x) + wheelTrail(uMoverFromClip[car]'));
  assert.ok(MOTION_FRAGMENT.includes('if(mover < 0) return shutterTrail(uv, depth);'));
  const kept = (pixels: number, high: number): number => pixels * SHUTTER.calmShare / (1 + pixels * SHUTTER.calmShare / (high * SHUTTER.calmHeights));
  assert.ok(kept(48, 1080) < 1.5 && kept(400, 1080) < 1.5 && kept(2, 1080) < 0.4);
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

test('smoke and thin wires take most of the smear out of the picture behind them, in the motion and in the lens', () => {
  const picture = new THREE.Texture(), motion = new PixelMotionPass(undefined, null, 0.5, 900, picture);
  assert.equal(motion.uniforms['uScene']?.value, picture);
  assert.ok(MOTION_FRAGMENT.includes('trailOf(vUv, depth, mover) * uScreenSize * heldShare(solidShare(ivec2(gl_FragCoord.xy)))'));
  const lens = createLensShader().fragmentShader;
  assert.ok(lens.includes('trailOf(uv, depth, mover) * fade * heldShare(solid)'));
  assert.ok(lens.includes('mix(own, passingTrail(uv, own, fade), solid)'), 'the road beside the smoke may not lend it its long trail');
  assert.deepEqual([HOLDS_SHAPE.blendSrc, HOLDS_SHAPE.blendDst], [THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor]);
  assert.deepEqual([HOLDS_SHAPE.blendSrcAlpha, HOLDS_SHAPE.blendDstAlpha], [THREE.ZeroFactor, THREE.OneMinusSrcAlphaFactor]);
  const solid = (alpha: number): number => smoothstep(HELD.from, HELD.to, alpha);
  assert.ok(HELD.share > 0 && HELD.share < 0.3 && solid(1) === 1 && solid(0) === 0);
  assert.ok(solid(0.25) < 0.25, 'thick smoke keeps its shape');
  assert.ok(solid(0.75) > 0.9, 'the thinnest leaf edge, three quarters after the resolve, keeps nearly its whole trail');
});

test('the road beside the car and in the middle of the picture keeps its marks, the sides of the picture streak', () => {
  const { middle, beside } = SHUTTER;
  assert.ok(MOTION_FRAGMENT.includes(`return mix(${middle.share}, 1.0, smoothstep(${middle.from}, ${middle.to}, abs(uv.x - 0.5))) * mix(1.0, ${beside.share}, max(beside, shaded * uSunward.w));`));
  assert.ok(createLensShader().fragmentShader.includes('* calmRoad(source, rim.depth, place));'));
  assert.ok(middle.share >= 0.4 && middle.share < 0.7 && middle.from < 0.2 && middle.to < 0.5);
  assert.ok(beside.half[0] < SHUTTER.carHalfExtents[0] && beside.half[1] < SHUTTER.carHalfExtents[2] && beside.reach > 1.5 && beside.share < 0.2);
  const shadowEdge = 60 * SHUTTER.exposureSeconds * middle.share * beside.share;
  assert.ok(shadowEdge < 0.12, `the shadow of a car at 134 mph smears over ${shadowEdge} m`);
});

test('a shadow travels with its car, so the road inside it stays crisp for the player and for cars that keep pace', () => {
  const shutter = new CameraShutter(), { uniforms } = new PixelMotionPass(shutter), { margin, soft } = SHUTTER.shade;
  assert.equal(uniforms['uSunward']?.value, shutter.sunward);
  assert.equal(uniforms['uMoverSunward']?.value, shutter.moverSunward);
  assert.ok(MOTION_FRAGMENT.includes('uMoverSizes[i].w, uMoverSunward[i]) * uMoverCalm[i].x);'), 'an oncoming car does not keep pace, its shadow streaks');
  assert.ok(MOTION_FRAGMENT.includes('if(uSunward.w > 0.0 && depth < 1.0){'), 'no sun, no work');
  const inside = (place: THREE.Vector3, sun: THREE.Vector3): number => {
    const [wide, tall, long] = SHUTTER.carHalfExtents, room = new THREE.Vector3(wide, tall, long).addScalar(margin), from = place.clone().setY(place.y - SHUTTER.carCentreY);
    let enter = 0, leave = Infinity;
    for (const axis of ['x', 'y', 'z'] as const) {
      const first = (-room[axis] - from[axis]) / sun[axis], second = (room[axis] - from[axis]) / sun[axis];
      enter = Math.max(enter, Math.min(first, second));
      leave = Math.min(leave, Math.max(first, second));
    }
    return smoothstep(0, soft, leave - enter);
  };
  const sun = new THREE.Vector3(0.8, 0.35, 0.3).normalize();
  assert.equal(inside(new THREE.Vector3(0, 0, 0), sun), 1);
  assert.equal(inside(new THREE.Vector3(-2.4, 0, -0.6), sun), 1, 'the shadow falls away from the sun');
  assert.equal(inside(new THREE.Vector3(3, 0, 0), sun), 0);
  assert.equal(inside(new THREE.Vector3(-9, 0, 0), sun), 0);
});

test('the lens knows how the player car turned under the camera and only looks near it', () => {
  const shutter = new CameraShutter(), { uniforms } = new PixelMotionPass(shutter), lens = createLensShader().fragmentShader;
  assert.equal(uniforms['uSwingPreviousClip']?.value, shutter.swingPreviousClip);
  assert.equal(uniforms['uSwingBounds']?.value, shutter.swingBounds);
  assert.equal(uniforms['uSwing']?.value, 0);
  assert.ok(lens.includes('bool swings = uSwing > 0.0 && uShutter > 0.0 && all(greaterThan(source, uSwingBounds.xy)) && all(lessThan(source, uSwingBounds.zw));'));
  assert.ok(lens.includes('if(swings) colour = swungCar(source, depth, colour, known < 0.5 ? colour : behind, inside);'), 'the fire of the exhaust stays in a drift');
  assert.equal(lens.split('ivec2 spot = swingSpot(uv, trail, i, jitter);').length, 3, 'the road behind the swinging car is blurred wherever one of its samples misses the car');
  assert.ok(lens.includes('(car.rgb + behind * ('));
  assert.ok(SHUTTER.swing.whole > SHUTTER.multiSamplePixels && SHUTTER.swing.whole < SHUTTER.swing.samples / 2, 'a short swing needs no scattered samples');
  assert.ok(MOTION_FRAGMENT.includes(`min(1.0, ${SHUTTER.swing.most} * uScreenSize.y`));
});
