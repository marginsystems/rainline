import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import sharp from 'sharp';
import * as THREE from 'three';
import { readModel } from '../../render/models.ts';
import { createMirageUniforms } from './finish.ts';
import { LANDMARK_SKIN, landmarkSkin, shapeOf, type LandmarkModel, type LandmarkPicture, type LandmarkSkin } from './landmark-skin.ts';

const SHIPPED: Readonly<Record<string, readonly LandmarkPicture[]>> = { 'tracking-station': ['base', 'surface'], port: ['base', 'surface', 'night'] };
const MOST = { side: 2048, triangles: 90_000, megabytes: 5 } as const;
const model: LandmarkModel = { root: new THREE.Group(), pictures: { base: new THREE.Texture(), surface: new THREE.Texture(), night: new THREE.Texture() } };

function programOf(skin: LandmarkSkin): { readonly vertex: string; readonly fragment: string; readonly uniforms: Record<string, THREE.IUniform> } {
  const material = landmarkSkin(model, createMirageUniforms(), skin), shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return { vertex: shader.vertexShader, fragment: shader.fragmentShader, uniforms: shader.uniforms };
}

test('the baked sun reaches both kinds of direct light, after the baked occlusion', () => {
  const { fragment } = programOf({ name: 'probe' }), at = fragment.indexOf('float landmarkSun');
  assert.ok(at > fragment.indexOf('#include <aomap_fragment>') && fragment.includes('texelRoughness.b'));
  assert.ok(fragment.indexOf('reflectedLight.directDiffuse *= landmarkSun', at) > 0 && fragment.indexOf('reflectedLight.directSpecular *= landmarkSun', at) > 0);
});

test('bars stay a pixel wide and hanging parts follow their rope', () => {
  const bars = programOf({ name: 'probe-bars', bars: true, hangs: true }), plain = programOf({ name: 'probe-plain' });
  assert.equal(bars.vertex.split('attribute vec4 _axis;').length, 2);
  assert.ok(bars.vertex.includes('_axis.w * aDrop') && bars.vertex.includes('barGrow') && bars.fragment.includes('vCover'));
  assert.ok(!plain.vertex.includes('_axis') && !plain.fragment.includes('vCover'));
});

test('the lamps of a landmark go out by day and leave the light of the launch alone', () => {
  for (const bars of [false, true]) {
    const { fragment } = programOf({ name: `probe-night-${bars}`, bars });
    assert.ok(fragment.includes('totalEmissiveRadiance += emissive * emissiveColor.rgb * (') && fragment.includes('uTurn - 1.0);'));
    assert.ok(!/totalEmissiveRadiance \*= [^;]*uTurn/.test(fragment));
  }
});

test('a landmark that comes late fades in', () => {
  const shown = { value: 0 }, { fragment, uniforms } = programOf({ name: 'probe-late', shown });
  assert.ok(fragment.includes('>= uShown) discard'));
  assert.equal(uniforms.uShown, shown);
});

test('each finish has its own program', () => {
  const shared = createMirageUniforms(), keys = [{ name: 'a' }, { name: 'a', bars: true }, { name: 'b', bars: true, hangs: true }].map((skin) => landmarkSkin(model, shared, { ...skin, name: `${skin.name}-${String('bars' in skin)}` }).customProgramCacheKey());
  assert.equal(new Set(keys).size, keys.length);
});

test('every shipped landmark has its pictures and stays inside its budget', async () => {
  for (const [name, pictures] of Object.entries(SHIPPED)) {
    const path = `public/${LANDMARK_SKIN.folder}/${name}`, file = readFileSync(`${path}.glb`), { scene } = await readModel(new Uint8Array(file).buffer, '');
    let triangles = 0;
    scene.traverse((part) => { if (part instanceof THREE.Mesh) triangles += (shapeOf({ root: scene, pictures: {} }, part.name).index?.count ?? 0) / 3; });
    assert.ok(triangles > 5000 && triangles < MOST.triangles, `${name}: ${triangles} triangles`);
    assert.ok(statSync(`${path}.glb`).size < MOST.megabytes * 2 ** 20, name);
    for (const kind of pictures) {
      const { width = 0, height = 0 } = await sharp(`${path}-${kind}.webp`).metadata();
      assert.ok(width > 0 && width <= MOST.side && height > 0 && height <= MOST.side, `${name} ${kind}: ${width} x ${height}`);
    }
  }
});
