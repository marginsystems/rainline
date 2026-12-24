import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { HELD } from '../render/pixel-motion.ts';
import { PlanarReflection } from '../render/reflection.ts';
import { createRoadSurface, grainBlur, ROAD, SOFT_GRAIN, STREAK, TAIL_ON_ROAD, TAR_SEAL, TAR_SNAKES } from './road-material.ts';

const compiled = (streaked: boolean) => {
  const road = createRoadSurface(new PlanarReflection(), 3.5, 7, 1, false, streaked), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(road.material.onBeforeCompile, road.material, [shader, null]);
  return { road, shader };
};

const SEAL_LINES = ['float tarSnake', 'float tarCrack', 'float tarSeal', 'diffuseColor.rgb = mix('];

test('tar seal chunk declares every term it blends into the asphalt', () => {
  for (const line of SEAL_LINES) assert.ok(TAR_SEAL.includes(line), line);
  assert.ok(!TAR_SEAL.includes('${'), 'template fully resolved');
  assert.ok(!TAR_SEAL.includes('NaN') && !TAR_SEAL.includes('undefined'));
});

test('tar seal fades with pixel footprint instead of aliasing', () => {
  assert.match(TAR_SEAL, /min\(1\.0, tarBand \/ max\(roadFootprint/);
  assert.match(TAR_SEAL, /fwidth\(tarLevel\)/);
  assert.match(TAR_SEAL, /fwidth\(tarCross\)/);
});

test('tar snakes stay thin, dark and patchy', () => {
  assert.ok(TAR_SNAKES.patch[0] < TAR_SNAKES.patch[1]);
  assert.ok(TAR_SNAKES.widthSpread[0] < TAR_SNAKES.widthSpread[1]);
  assert.ok(TAR_SNAKES.halfWidth * TAR_SNAKES.widthSpread[1] < 0.1);
  assert.ok(TAR_SNAKES.crackHalfWidth < TAR_SNAKES.halfWidth);
  assert.ok(TAR_SNAKES.cover > 0 && TAR_SNAKES.cover <= 1);
  for (const channel of TAR_SNAKES.colour) assert.ok(channel < 0.05);
  assert.ok(TAR_SNAKES.roughness > 0 && TAR_SNAKES.roughness < 1);
  assert.ok(TAR_SNAKES.crackKeep > 0 && TAR_SNAKES.crackKeep < 1);
});

test('the road counts its blur from the size its mirror was drawn at', () => {
  const mirror = new PlanarReflection(), { material } = createRoadSurface(mirror, 3.5, 7), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms.uMirrorLevel, mirror.level);
  assert.match(shader.fragmentShader, /float surfaceMip = mix\(3\.1, puddleMip, puddle\) \+ uMirrorLevel;/);
});

test('a streaked road draws lamps out towards the driver without adding light or a larger mirror', () => {
  const fragmentOf = (streaked: boolean): string => compiled(streaked).shader.fragmentShader;
  const looks = (text: string): number => text.split('textureLod(tReflection').length - 1;
  assert.equal(looks(fragmentOf(false)), 1);
  assert.equal(looks(fragmentOf(true)), STREAK.taps.length);
  assert.ok(Math.abs(STREAK.taps.reduce((sum, [, share]) => sum + share, 0) - 1) < 1e-9);
  assert.ok(STREAK.spread[1] < STREAK.spread[0] / 5, 'standing water keeps a sharp mirror');
  assert.ok(STREAK.below < 1, 'no sample crosses the horizon');
  assert.match(fragmentOf(true), /float roadGrit = clamp\(.*\) \* 0\.8 \* \(1\.0 - distanceFilter\)/, 'stones smaller than a pixel leave the mirror alone');
});

test('the grain is sharp on a slow road and too soft to draw lines on a fast one', () => {
  assert.equal(grainBlur(0), 0);
  assert.ok(grainBlur(6) < 0.1 && grainBlur(50) > 2.5 && grainBlur(200) === SOFT_GRAIN.most);
  for (let speed = 0; speed < 90; speed += 0.5) assert.ok(grainBlur(speed + 0.5) >= grainBlur(speed) && grainBlur(speed + 0.5) - grainBlur(speed) < 0.12, `${speed}`);
  const { fragmentShader } = compiled(true).shader, plain = compiled(false).shader.fragmentShader;
  for (const look of ['texture2D( map, vMapUv, uGrain )', 'texture2D( roughnessMap, vRoughnessMapUv, uGrain )', 'texture2D( normalMap, vNormalMapUv, uGrain )']) assert.ok(fragmentShader.includes(look), look);
  assert.ok(!plain.includes('uGrain') && !plain.includes('uTail'));
});

test('the road follows the car: its tail lamps stand behind it and the grain never softens at once', () => {
  const { road, shader: { uniforms } } = compiled(true), tail = uniforms.uTail?.value, before = uniforms.uGrain?.value;
  road.follow({ x: 10, z: 20, yaw: Math.PI / 2, speed: 50, dt: 1 / 60 });
  assert.ok(tail instanceof THREE.Vector4);
  assert.ok(Math.abs(tail.x - (10 - TAIL_ON_ROAD.behind)) < 1e-9 && Math.abs(tail.y - 20) < 1e-9 && Math.abs(tail.z - 1) < 1e-9);
  assert.equal(before, 0);
  assert.ok(uniforms.uGrain?.value > 0 && uniforms.uGrain?.value < 0.3);
  for (let i = 0; i < 240; i++) road.follow({ x: 10, z: 20, yaw: 0, speed: 50, dt: 1 / 60 });
  assert.ok(Math.abs(uniforms.uGrain?.value - grainBlur(50)) < 0.01);
});

test('puddles on a streaked road are no longer than twice their width', () => {
  const [across, along] = STREAK.basin;
  assert.ok(across / along < 2 && 1 / along > 3);
  assert.ok(STREAK.matte[1] > STREAK.matte[0] && STREAK.matte[1] < 0.5, 'matte asphalt stays matte');
  assert.ok(ROAD.puddleMip[0] < 1);
});

test('what the water mirrors keeps its shape at speed, because it does not move with the asphalt', () => {
  const held = 1 - STREAK.still, share = HELD.share + (1 - HELD.share) * smoothstep(HELD.from, HELD.to, held);
  assert.ok(share > 0.3 && share < 0.5, `${share}`);
  assert.ok(compiled(true).shader.fragmentShader.includes('#include <opaque_fragment>\ngl_FragColor.a = 1.0 - puddle * uWetness * 0.72;'));
  assert.ok(!compiled(false).shader.fragmentShader.includes('gl_FragColor.a'), 'a plain road keeps its whole trail');
});

test('the tail lamps mirror towards the viewer, only on a wet road and only seen from behind', () => {
  const { fragmentShader } = compiled(true).shader, light = fragmentShader.slice(fragmentShader.indexOf('vec2 tailAway'));
  assert.match(fragmentShader, /if \(uWetness > 0\.0\) \{\s+vec2 tailAway/);
  assert.ok(light.includes('float tailFar = max(length(tailWay), 0.01);') && light.includes('-dot(tailWay, uTail.zw))'));
  assert.ok(TAIL_ON_ROAD.seen[0] > 0 && TAIL_ON_ROAD.gain * TAIL_ON_ROAD.matte < 0.1, 'matte asphalt only glows');
});
