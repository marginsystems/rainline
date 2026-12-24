import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { POINT_SCALE } from '../../render/point-size.ts';
import { createMirageUniforms } from './finish.ts';
import { partMaterial } from './parts.ts';
import { SHOPS } from './shop-list.ts';
import { SHOPFRONT, signGlow, signMaterial, wetCloth } from './shopfront.ts';

test('a sign in a smaller mirror reads the sheet as sharply as in a full one, so the signs beside it never bleed in', () => {
  const material = signMaterial(createMirageUniforms(), new THREE.Texture(), 'shop-sign'), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms.uPointScale, POINT_SCALE);
  assert.match(shader.fragmentShader, /texture2D\(map, vMapUv, log2\(uPointScale\)\)/);
  assert.equal(material.color.getHex(), 0xffffff);
});

test('a shut shop has a dark sign, an open one the brightest, and none is bright enough to burn out', () => {
  for (const shop of SHOPS) {
    const glow = signGlow(shop, true), most = SHOPFRONT.glow[shop.kind];
    assert.ok(shop.night === 'shutter' ? glow === 0 : shop.night === 'open' ? glow === most : glow > 0 && glow < most, shop.name);
    assert.ok(glow < 0.35, shop.name);
    assert.equal(signGlow(shop, false), 0, shop.name);
  }
});

test('a parasol gets darker as the rain sets in, in a program of its own', () => {
  const shared = createMirageUniforms(), dry = partMaterial(shared, 'near-canvas', {}), wet = wetCloth(partMaterial(shared, 'near-canvas', {})), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(wet.onBeforeCompile, wet, [shader, null]);
  assert.ok(SHOPFRONT.cloth.wet < 1 && shader.fragmentShader.includes('uniform float uTurn;') && shader.fragmentShader.includes(`diffuseColor.rgb *= mix(1.0, ${SHOPFRONT.cloth.wet}, uTurn);`));
  assert.notEqual(wet.customProgramCacheKey(), dry.customProgramCacheKey());
});
