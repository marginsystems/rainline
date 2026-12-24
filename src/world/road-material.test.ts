import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { PlanarReflection } from '../render/reflection.ts';
import { createRoadSurface, TAR_SEAL, TAR_SNAKES } from './road-material.ts';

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
