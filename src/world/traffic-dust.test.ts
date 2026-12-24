import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { dustPaint, ROAD_DUST } from './traffic-dust.ts';

test('road dust lies on the lower body and keeps an earlier shader change', () => {
  const material = new THREE.MeshStandardMaterial(), seen: string[] = [];
  material.onBeforeCompile = () => { seen.push('before'); };
  dustPaint(material);
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { vertexShader, fragmentShader, uniforms: {} };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.deepEqual(seen, ['before']);
  assert.match(shader.vertexShader, /vDusty = position;/);
  assert.match(shader.fragmentShader, /mix\(diffuseColor\.rgb, vec3\(.+\), roadDust\(\)\)/);
  assert.match(shader.fragmentShader, /mix\(roughnessFactor, .+, roadDust\(\)\)/);
  assert.match(material.customProgramCacheKey(), /\|dust$/);
  assert.ok(ROAD_DUST.lowMetres < ROAD_DUST.highMetres && ROAD_DUST.most < 0.6);
  assert.ok(Math.abs(ROAD_DUST.share.even + ROAD_DUST.share.broad + ROAD_DUST.share.fine - 1) < 1e-9);
});
