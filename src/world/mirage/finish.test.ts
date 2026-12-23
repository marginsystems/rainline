import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { pixelsAcross } from '../../render/pixel-footprint.ts';
import { createMirageUniforms, finish, SLIM, type FinishOptions } from './finish.ts';
import { BRIDGE } from './bridge-plan.ts';

const VIEW = { metres: 90, fov: 60, tall: 1080 } as const;

function shaderOf(options: FinishOptions): { readonly vertexShader: string; readonly fragmentShader: string; readonly uniforms: Record<string, THREE.IUniform> } {
  const material = finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'probe', options);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader;
}

test('a bridge rope is thinner than a pixel from the approach, so it takes the slim finish', () => {
  assert.ok(pixelsAcross(BRIDGE.hanger.thick, VIEW.metres, VIEW.fov, VIEW.tall) < SLIM.pixels);
  const { vertexShader: source, uniforms } = shaderOf({ slim: true });
  assert.ok(source.indexOf('transformed *= slimGrow') > 0 && source.indexOf('transformed *= slimGrow') < source.indexOf('vec4 miragePlace'));
  assert.ok('uTall' in uniforms);
  assert.ok(!shaderOf({}).vertexShader.includes('slimGrow'));
});

test('a lean surface works out its world place and sun place per pixel, and the others still send them', () => {
  const lean = shaderOf({ lean: true, probes: true }), full = shaderOf({ probes: true });
  for (const text of [lean.vertexShader, lean.fragmentShader]) assert.doesNotMatch(text, /varying (vec3 vMirage|vec4 vDirectionalShadowCoord)/);
  assert.ok(lean.fragmentShader.indexOf('vMirage = cameraPosition - (') > 0 && lean.fragmentShader.indexOf('vMirage = cameraPosition - (') < lean.fragmentShader.indexOf('probeSpot = vMirage'));
  assert.match(full.vertexShader, /varying vec3 vMirage;/);
  assert.match(full.fragmentShader, /varying vec3 vMirage;/);
  assert.match(full.vertexShader, /#include <shadowmap_pars_vertex>/);
});
