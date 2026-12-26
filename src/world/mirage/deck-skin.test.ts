import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { castSkin, deckClock, forkClock, lensSkin, markSkin, steelSkin } from './deck-skin.ts';
import { createMirageUniforms } from './finish.ts';
import { rampSkin } from './ramp-skin.ts';
import { slipSkin } from './slip-skin.ts';

const { shared } = BAKE_WORLD, clock = deckClock();
const SKINS = [rampSkin(shared, clock, { from: 1254.8, long: 9.4, step: { along: 1284.9, until: 6.4 } }), slipSkin(shared, clock, 1996, 9.3), steelSkin(shared, clock, 'test-steel'), castSkin(shared, clock, 'test-cast'), lensSkin(shared, clock, 'test-lens'), markSkin(shared, clock, 'test-marks')];

test('every skin of the ramps follows the wave through one clock and has clean shader text', () => {
  for (const material of SKINS) {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, source = { uniforms: { ...THREE.ShaderLib.physical.uniforms } as Record<string, THREE.IUniform>, vertexShader, fragmentShader }, plain = fragmentShader;
    Reflect.apply(material.onBeforeCompile, material, [source, null]);
    assert.equal(source.uniforms.uStation, clock.uStation);
    const own = source.fragmentShader.replace(plain, ''), all = source.vertexShader + source.fragmentShader;
    assert.ok(!/NaN|undefined|Infinity/.test(all));
    for (const name of ['aLock', 'vLock', 'vRest']) assert.ok(source.vertexShader.includes(name));
    for (const [, inside = ''] of own.matchAll(/deck\w+ = [^;]*\bpow\(([^,]*)/g)) assert.ok(inside.startsWith('max('), inside);
    assert.equal((source.fragmentShader.match(/uniform float uStation;/g) ?? []).length, 1);
    assert.equal((source.fragmentShader.match(/varying float vLock;/g) ?? []).length, 1);
  }
});

test('the old lines and the fork read one clock, and every world has its own', () => {
  assert.equal(forkClock(shared), forkClock(shared));
  assert.notEqual(forkClock(shared), forkClock(createMirageUniforms()));
});
