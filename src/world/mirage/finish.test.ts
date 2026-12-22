import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { pixelsAcross } from '../../render/pixel-footprint.ts';
import { createMirageUniforms, finish, SLIM } from './finish.ts';
import { TRAIN } from './train.ts';

const VIEW = { metres: 90, fov: 60, tall: 1080 } as const;

function vertexOf(slim: boolean): { readonly source: string; readonly uniforms: Record<string, THREE.IUniform> } {
  const material = finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'probe', { slim });
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return { source: shader.vertexShader, uniforms: shader.uniforms };
}

test('the handrail is thinner than a pixel from the approach, so it takes the slim finish', () => {
  for (const { thick } of TRAIN.handrail.bars) assert.ok(pixelsAcross(thick, VIEW.metres, VIEW.fov, VIEW.tall) < SLIM.pixels);
  const { source, uniforms } = vertexOf(true);
  assert.ok(source.indexOf('transformed *= slimGrow') > 0 && source.indexOf('transformed *= slimGrow') < source.indexOf('vec4 miragePlace'));
  assert.ok('uTall' in uniforms);
  assert.ok(!vertexOf(false).source.includes('slimGrow'));
});
