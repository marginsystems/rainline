import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { POINT_SCALE } from '../../render/point-size.ts';
import { createMirageUniforms } from './finish.ts';
import { signMaterial } from './shopfront.ts';

test('a sign in a smaller mirror reads the sheet as sharply as in a full one, so the signs beside it never bleed in', () => {
  const material = signMaterial(createMirageUniforms(), new THREE.Texture(), 'shop-sign', false), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms.uPointScale, POINT_SCALE);
  assert.match(shader.fragmentShader, /texture2D\(map, vMapUv, log2\(uPointScale\)\)/);
  assert.equal(material.color.getHex(), 0xffffff);
});
