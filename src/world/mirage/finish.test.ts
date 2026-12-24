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

test('a lean surface knows how the camera looks before it is drawn, whatever picture it is drawn into', () => {
  const shared = createMirageUniforms(), lean = finish(new THREE.MeshStandardMaterial(), shared, 'probe', { lean: true }), camera = new THREE.PerspectiveCamera(60, 2, 0.1, 100);
  const drawn = (x: number, y: number, wide: number, tall: number): THREE.Vector4 => {
    Reflect.apply(lean.onBeforeRender, lean, [{ getCurrentViewport: (into: THREE.Vector4) => into.set(x, y, wide, tall) }, null, camera]);
    return shared.uEye.value.clone();
  };
  assert.deepEqual(drawn(0, 0, 800, 400).toArray().slice(2), [400, 200]);
  assert.deepEqual(drawn(100, 50, 400, 200).toArray().slice(2), [300, 150]);
});

test('a fire far away lights every finished material and costs nothing while it is out', () => {
  const material = finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'fire', {}), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.ok('uBlaze' in shader.uniforms && 'uBlazeAt' in shader.uniforms);
  assert.ok(shader.fragmentShader.includes('if (uBlaze.r > 0.0)'));
  assert.ok(shader.fragmentShader.indexOf('vec3 blazeWay') > shader.fragmentShader.indexOf('#include <normal_fragment_maps>'));
});

function sourcesOf(options: FinishOptions): { readonly vertex: string; readonly fragment: string } {
  const material = finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'probe', options);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return { vertex: shader.vertexShader, fragment: shader.fragmentShader };
}

test('a fading finish works out both weights and drops the pixels of the other version', () => {
  const { vertex, fragment } = sourcesOf({ fade: 'detail', world: 'both' });
  for (const part of ['attribute vec4 aFade;', 'vFade = (fadeFrom > 0.0 ? fadeFrom : fadeTo - 1.0) + 4.0 * aFade.w;']) assert.ok(vertex.includes(part), part);
  for (const part of ['varying float vFade;', 'fadeCut = floor(vFade / 4.0 + 0.5)', 'fadeNoise < fadeKept || fadeNoise >= 1.0 + fadeKept', 'fadeCut < -0.5']) assert.ok(fragment.includes(part), part);
  assert.ok(!vertex.includes('attribute float aCut;'));
  const plain = sourcesOf({ world: 'both' });
  assert.ok(plain.vertex.includes('attribute float aCut;') && !plain.vertex.includes('aFade') && !plain.fragment.includes('vFade'));
});

test('a thin fading thing gives up its light instead of its width', () => {
  const { vertex } = sourcesOf({ fade: 'detail', slim: true });
  assert.ok(vertex.indexOf('transformed *= slimGrow') < vertex.indexOf('vSlim *= 1.0 - fadeFrom'));
});

test('a plant shapes its cut before the holes are punched, its sun after the light and its tone at the very end', () => {
  const { fragment } = sourcesOf({ probes: true, cutout: 'float cutHere = 1.0;', lit: 'float litHere = probeCast;', shown: 'float shownHere = 1.0;' }), at = (text: string): number => {
    const found = fragment.indexOf(text);
    assert.ok(found > 0, text);
    return found;
  };
  assert.ok(at('float cutHere') < at('#include <alphatest_fragment>'));
  assert.ok(at('#include <lights_fragment_maps>') < at('probeCast = 0.0') && at('probeCast = 0.0') < at('float litHere'));
  assert.ok(at('float litHere') < at('float shownHere') && at('float shownHere') < at('#include <opaque_fragment>'));
  const plain = sourcesOf({ probes: true }).fragment;
  for (const chunk of ['#include <alphatest_fragment>', '#include <opaque_fragment>']) assert.equal(plain.split(chunk).length, 2, chunk);
});
