import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { POINT_SCALE } from '../../render/point-size.ts';
import { facadeMaterial } from './facade.ts';
import { createMirageUniforms } from './finish.ts';

test('a lit window blurs into its wall at the same distance in a smaller mirror as in a full one', () => {
  const material = facadeMaterial(createMirageUniforms(), 'facade', { world: 'night' }), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms.uPointScale, POINT_SCALE);
  assert.match(shader.fragmentShader, /fwidth\(vFacade\) \* 0\.75 \* uPointScale/);
});
