import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { RIVAL_WAY } from '../../sim/mirage/rival-way.ts';
import { CHASE } from '../camera/chase-camera.ts';
import { CRAFT_PLACES } from '../world/craft-pose.ts';
import { CLEAR_GLSL, CRAFT_GLSL, CRAFT_LIGHT, craftUniforms, drawFor, HASH_GLSL, HOLDS_WATER } from './craft-light.ts';
import { createCraftTrail, TRAIL } from './craft-trail.ts';
import { createSeaTextures } from './sea-textures.ts';

test('foam in the sun is warm and stays below white, in the shade it is bluish and clearly darker, at night it is dim', () => {
  const { sun, sky, froth } = CRAFT_LIGHT, lit = sun.day.map((value, i) => value * froth.most + (sky.day[i] ?? 0)), shade = sky.day.map((value) => value * froth.cavity[0]);
  assert.ok(Math.max(...lit) < 0.92 && (lit[0] ?? 0) > (lit[2] ?? 1));
  assert.ok(Math.max(...shade) < Math.min(...lit) / 4 && (shade[2] ?? 0) > (shade[0] ?? 1));
  for (const { day, night } of [sun, sky]) assert.ok(Math.min(...day) > Math.max(...night) * 4);
});

test('spray and foam keep their shape in the blur of the camera: they take the alpha of the picture down', () => {
  assert.deepEqual([HOLDS_WATER.blendSrc, HOLDS_WATER.blendDst, HOLDS_WATER.blendEquationAlpha, HOLDS_WATER.blendSrcAlpha], [THREE.OneFactor, THREE.OneMinusSrcAlphaFactor, THREE.ReverseSubtractEquation, THREE.OneFactor]);
  for (const text of [CRAFT_GLSL, HASH_GLSL, CLEAR_GLSL]) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});

test('one material serves every craft: the mesh says whose trail it draws, and which one is the player', () => {
  const uniforms = craftUniforms(createCraftTrail(), createSeaTextures()), material = new THREE.ShaderMaterial(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), material), own = { value: 1 };
  drawFor(mesh, material, uniforms, 2, own);
  const renderer = { getRenderTarget: () => ({ height: 512 }), getDrawingBufferSize: (size: THREE.Vector2) => size } as unknown as THREE.WebGLRenderer;
  mesh.onBeforeRender(renderer, new THREE.Scene(), new THREE.Camera(), mesh.geometry, material, new THREE.Group());
  assert.deepEqual([uniforms.uBody.value, uniforms.uTall.value, own.value, material.uniformsNeedUpdate, mesh.frustumCulled], [2, 512, 0, true, false]);
  assert.equal(uniforms.uTrail.value.length, TRAIL.bodies);
});

test('the own spray thins out before the body of the car, from the sills to the roof and back to the end of the jet, and stays thick at the floats', () => {
  const { body } = CRAFT_LIGHT, [half, tall, long] = body.half, float = CRAFT_PLACES.sponsonNose;
  assert.ok(body.least < 0.15 && body.up + tall >= 1.25 && body.up - tall > float[1] + 0.2);
  assert.ok(half > 0.85 && half + body.soft < float[0] && long - body.back > 2 && long - body.back + body.soft < 2.6);
  assert.ok(long + body.back > -CRAFT_PLACES.nozzle[2] && long + body.back + body.soft < 0.5 - CRAFT_PLACES.nozzle[2]);
  assert.ok(body.step < half && body.step * body.steps > 2);
});

test('a boat breaks through the spray of the others: nothing of theirs lies on its body or between it and the camera behind it, and what flies high above the sea leaves it alone', () => {
  const { swept } = CRAFT_LIGHT, { float } = RIVAL_WAY, roof = 1.3, planing = 0.3;
  assert.ok(swept.wide[0] >= float.half && swept.nose[0] >= float.front && swept.tail[1] <= Math.min(float.back, -CHASE.distance - 1));
  assert.ok(swept.high[0] >= roof && swept.low[1] < -planing && swept.low[0] >= -2);
  for (const [from, to] of Object.values(swept)) assert.ok(from < to);
  assert.equal(CLEAR_GLSL.split('sweptAway(place)').length - 1, 2);
  assert.match(CLEAR_GLSL, /if \(body == uBody \|\| uTrail\[body\]\.w < 0\.5\) continue;/);
});
