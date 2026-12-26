import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { DRAWBRIDGE } from './draw-plan.ts';
import { buildSplash, flownHigh, planSplash, SPLASH, SPLASH_SHADERS } from './drawbridge-spray.ts';
import type { Triple } from './solid.ts';

const hinge: Triple = [0, 0, 0], edge = 8.8, deck = 1, long = 80, rests: Triple[] = [10, 20, 30, 40, 50, 60, 70, long].flatMap((z): Triple[] => [[-edge, deck, z], [edge, deck, z]]), whole = planSplash(rests, hinge);

test('the landing throws water up on both sides and leaves the road itself free', () => {
  const { jets, drops } = whole, left = jets.filter(({ from }) => from[0] < 0);
  assert.equal(left.length * 2, jets.length);
  for (const { from, way } of jets) {
    assert.ok(Math.sign(from[0]) === Math.sign(way[0]) && Math.abs(from[0]) >= edge && from[1] < deck, from.join(' '));
    assert.ok(from[2] > 0 && from[2] < long + 2);
  }
  assert.ok(drops.length > jets.length * 10 && jets.every(({ film, mist }) => film + mist > 0));
  assert.deepEqual(planSplash(rests, hinge), whole);
});

test('a driver sees the tall jets above the rail half a second later, and they run away along the bridge', () => {
  const { jets: { up, film }, wall } = SPLASH.rows, rail = 1.3, tall = whole.jets.filter((jet) => jet.film === film);
  assert.ok(up[0] > wall.up[1] && film > wall.film);
  for (const { from, way } of tall) assert.ok(from[1] - deck + flownHigh(way[1], 0.5) > rail + 2.5);
  assert.ok(Math.max(...tall.map(({ way }) => flownHigh(way[1], 1.4))) > 12);
  const near = tall.filter(({ from }) => from[2] < 25), far = tall.filter(({ from }) => from[2] > 60);
  assert.ok(Math.max(...near.map(({ born }) => born)) + 0.1 < Math.min(...far.map(({ born }) => born)));
});

test('all the water has fallen before the bridge forgets its landing', () => {
  const { jets, drops } = whole, over = Math.max(...jets.map(({ born, sends, lives }) => born + sends + lives), ...drops.map(({ born, lives }) => born + lives));
  assert.ok(over < DRAWBRIDGE.spray, `${over}`);
  for (const { way, sends, lives } of jets) assert.ok(flownHigh(way[1] * (1 - SPLASH.weakens), lives) < 0 && sends < lives);
});

test('it is drawn only while it flies, and the drops streak with the camera, also after a cut', () => {
  const show = buildSplash(whole, BAKE_WORLD.shared), [jets, drops] = show.group.children, eye = new THREE.Vector3(0, 2, 0), seen = (): readonly (boolean | undefined)[] => [jets?.visible, drops?.visible];
  assert.ok(drops instanceof THREE.Mesh && drops.material instanceof THREE.ShaderMaterial);
  assert.deepEqual(seen(), [false, false]);
  show.update(null, eye, 0.02);
  assert.deepEqual(seen(), [false, false]);
  show.update(0.4, eye.clone().setZ(1), 0.02);
  assert.deepEqual(seen(), [true, true]);
  const rushing = drops.material.uniforms['uEyeSpeed']?.value;
  assert.ok(rushing instanceof THREE.Vector3 && Math.abs(rushing.z - 50) < 1e-6);
  show.update(0.42, eye.clone().setZ(900), 0.02);
  assert.ok(rushing.length() <= SPLASH.rush + 1e-6);
  show.update(DRAWBRIDGE.spray, eye, 0.02);
  assert.deepEqual(seen(), [false, false]);
});

test('its shaders take no root of a negative number and write every number as a decimal', () => {
  for (const { vertex, fragment } of Object.values(SPLASH_SHADERS)) for (const text of [vertex, fragment]) {
    assert.doesNotMatch(text, /pow\((?!max\()/);
    assert.doesNotMatch(text, /sqrt\((?!max\()/);
    assert.doesNotMatch(text, /NaN|undefined|e-\d/);
    assert.doesNotMatch(text, /[ (,*+/-]\d+(?![\d.]|\w)/);
  }
});
