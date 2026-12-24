import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { besideHands, pastHands, restingPalms, TOUCH, TOUCH_GLSL } from './touch.ts';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const palms = [at(0, 0, 0), at(-0.4, 0, 0)], up = at(0, 1, 0), { round, most } = TOUCH;

test('a surface next to a hand is darker the closer it is, and one across the cabin is not touched', () => {
  const seen = (away: number): number => besideHands(at(away, 0, 0), at(-1, 0, 0), palms), touching = seen(round);
  let last = touching;
  for (let away = round + 0.005; away < 1; away += 0.005) {
    const kept = seen(away);
    assert.ok(kept > last && kept - last < 0.2 && kept < 1, `${away} m: ${last} to ${kept}`);
    last = kept;
  }
  assert.ok(touching > 0 && touching < 1 - most * 0.9 && last > 0.99);
});

test('what looks at the hand loses more light than what looks along it or away from it', () => {
  const [toward, along, away] = [at(-1, 0, 0), up, at(1, 0, 0)].map((facing) => besideHands(at(0.08, 0, 0), facing, palms));
  assert.ok(toward !== undefined && along !== undefined && away !== undefined && toward < along && along < away && away > 0.99);
  assert.ok(Number.isFinite(besideHands(at(0, 0, 0), up, palms)) && besideHands(at(0, 0, 0), up, palms) > 0);
});

test('the back of the hand keeps its light', () => {
  for (const out of [at(1, 0, 0), at(0, 1, 0), at(0, 0.6, 0.8)]) assert.ok(besideHands(out.clone().multiplyScalar(round * 0.9), out, palms) > 0.95);
});

test('a hand throws a shadow away from the light, never on itself, and its edge is soft', () => {
  const soft = 0.01, sun = at(0, 1, 0), clear = TOUCH.cast.clear[1];
  assert.ok(pastHands(at(0, -clear - 0.02, 0), sun, soft, palms) < 0.01);
  assert.equal(pastHands(at(0, clear + 0.02, 0), sun, soft, palms), 1);
  assert.equal(pastHands(at(round, 0, 0), sun, soft, palms), 1);
  let last = 0, steps = 0;
  for (let x = 0; x < round * 2; x += 0.0005) {
    const seen = pastHands(at(x, -0.3, 0), sun, soft, palms);
    assert.ok(seen >= last && seen - last < 0.2, `${x} m: ${last} to ${seen}`);
    if (seen > 0.02 && seen < 0.98) steps++;
    last = seen;
  }
  assert.ok(last === 1 && steps > 5);
});

test('the hands lie on both sides of the wheel, and the shader knows both', () => {
  const [right, left] = restingPalms();
  assert.ok(right && left && right.x > 0 && left.x === -right.x && right.y === left.y && right.z === left.z);
  for (const hand of ['uCabinHands[ 0 ]', 'uCabinHands[ 1 ]']) assert.equal(TOUCH_GLSL.split(hand).length, 3);
  assert.doesNotMatch(TOUCH_GLSL, /NaN|undefined|\d[eE]-/);
});
