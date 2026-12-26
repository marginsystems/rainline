import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { deckClock } from './deck-skin.ts';
import { GLINT } from './finish.ts';
import { lampGrows, RAMP_SKIN, rampSkin } from './ramp-skin.ts';

const { shared } = BAKE_WORLD, clock = deckClock(), skin = rampSkin(shared, clock, { from: 1254.8, long: 9.4, step: { along: 1284.9, until: 6.4 } });

function shaderOf(material: THREE.MeshStandardMaterial): { readonly uniforms: Record<string, THREE.IUniform>; readonly fragmentShader: string } {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, source = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader, fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [source, null]);
  return source;
}

test('wet and damp concrete flow into each other and no part of it is a mirror', () => {
  const { wet, rough } = RAMP_SKIN, { fragmentShader } = shaderOf(skin);
  assert.ok(!/NaN|undefined|Infinity/.test(fragmentShader));
  assert.ok(wet.from[1] - wet.from[0] > 0.45, 'a narrow band would cut puddles out of the deck');
  assert.ok(rough.damp >= 0.5 && rough.wet >= 0.34 && rough.far > rough.wet, 'far away the deck is rough, so nothing sparkles there');
  assert.ok(fragmentShader.includes('fwidth(vDeck)'));
  assert.ok(Math.abs(wet.share.reduce((sum, part) => sum + part, 0) - 1) < 1e-9);
});

test('the lamps glint on the wet deck no harder than on the wet asphalt beside it', () => {
  const { fragmentShader } = shaderOf(skin), limit = fragmentShader.indexOf('reflectedLight.directSpecular *= mix(1.0, mix(');
  assert.ok(limit > fragmentShader.indexOf('#include <lights_fragment_maps>') || !fragmentShader.includes('#include <lights_fragment_maps>'));
  assert.ok(limit > 0 && fragmentShader.includes('radiance *= mix(1.0,'));
  assert.ok(fragmentShader.includes(GLINT.hue('0.8')) && fragmentShader.indexOf(GLINT.hue('0.8')) < limit, 'a warm lamp leaves a warm glint, without a pale spot in it');
});

test('without a mirror the deck asks for none, and the wave drives it through one clock', () => {
  const { uniforms } = shaderOf(skin);
  assert.equal(uniforms.uMirror?.value, 0);
  assert.equal(uniforms.uStation, clock.uStation);
});

test('the runway lamps get brighter one after the other towards the lip', () => {
  const lamps = Array.from({ length: 20 }, (_, k) => lampGrows(SKY.nose + (SKY.leaps - SKY.nose) * k / 19));
  lamps.slice(1).forEach((lamp, k) => assert.ok(lamp > (lamps[k] ?? 0)));
  assert.ok((lamps.at(-1) ?? 0) > (lamps[0] ?? 0) * 2.5 && lampGrows(0) === lamps[0] && lampGrows(9999) === lamps.at(-1));
});

test('a touch device gets a shorter text with the same places', () => {
  const site = { from: 1254.8, long: 9.4, step: { along: 1284.9, until: 6.4 } }, [full, light] = [false, true].map((less) => shaderOf(rampSkin(shared, clock, { ...site, light: less })).fragmentShader);
  assert.ok(full && light && light.length < full.length && !/NaN|undefined/.test(light));
});
