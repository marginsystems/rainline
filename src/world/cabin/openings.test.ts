import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { fromBehind, OPENINGS, openingsGlsl, overDash, panesOf, paneThrough, throughGlass, throughPane } from './openings.ts';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const flank = (place: (x: number) => number) => [at(place(-0.59), -0.2, -1.06), at(place(-0.59), -0.2, 0.36), at(place(-0.43), 0.17, 0.43), at(place(-0.43), 0.15, -0.47)] as const;
const SCREEN = [at(-0.57, -0.24, -1.16), at(1.25, -0.24, -1.16), at(1.04, 0.18, -0.44), at(-0.36, 0.18, -0.44)] as const, NEAR = flank((x) => x), FAR = flank((x) => OPENINGS.middle * 2 - x);
const front = paneThrough('front', SCREEN), left = paneThrough('left', NEAR);
const towards = (x: number, y: number, z: number): THREE.Vector3 => at(x, y, z).normalize();
const hand = at(0.16, -0.2, -0.6), { sun } = OPENINGS.soft;

function glass(name: string, ...sides: readonly (typeof NEAR)[]): THREE.Mesh {
  const geometry = new THREE.BufferGeometry().setFromPoints(sides.flat());
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(sides.flatMap(() => [0, 0, 1, 0, 1, 1, 0, 1]), 2));
  return Object.assign(new THREE.Mesh(geometry), { name });
}

test('every window is measured from its own glass, and a cabin that lacks one is refused', () => {
  const cabin = (...sides: readonly (typeof NEAR)[]): THREE.Object3D => new THREE.Group().add(glass('GlassWindscreen', SCREEN), glass('GlassSideWindow', ...sides));
  const [screen, near, far] = panesOf(cabin(NEAR, FAR));
  assert.deepEqual([screen?.name, near?.name, far?.name], ['front', 'left', 'right']);
  assert.ok(near && far && near.middle.x < OPENINGS.middle && far.middle.x > OPENINGS.middle && Math.abs(near.outward.x + far.outward.x) < 1e-5);
  for (const lone of [NEAR, FAR]) assert.throws(() => panesOf(cabin(lone)), /GlassSideWindow has no glass on one side/);
});

test('the driver sits behind every window', () => {
  for (const pane of [front, left]) assert.ok(pane.level > 0 && Math.abs(pane.outward.length() - 1) < 1e-9);
  assert.ok(front.outward.z < 0 && front.outward.y > 0);
  assert.ok(left.outward.x < 0);
});

test('light comes in through the windscreen and stops at the roof', () => {
  assert.equal(throughPane(front, hand, towards(0, 0.4, -0.9), sun), 1);
  assert.equal(throughPane(front, at(0.1, -0.35, -0.3), towards(0, 1, 0.1), sun), 0);
  assert.equal(throughPane(front, at(0.1, -0.35, -0.3), towards(0, 0.4, 0.9), sun), 0);
});

test('the pillar between two windows throws a shadow that moves without a jump', () => {
  let last = Number.NaN, lit = 0, dark = 0;
  for (let turn = 0; turn < Math.PI / 2; turn += 0.002) {
    const share = throughGlass([front, left], hand, towards(-Math.sin(turn), 0.12, -Math.cos(turn)), sun);
    if (Number.isFinite(last)) assert.ok(Math.abs(share - last) < 0.35, `${turn}: ${last} to ${share}`);
    if (share > 0.99) lit++;
    if (share < 0.01) dark++;
    last = share;
  }
  assert.ok(lit > 100 && dark > 10, `${lit} lit, ${dark} dark`);
});

test('the top of the dashboard in front of the glass line is always in the open', () => {
  const dash = at(0.34, -0.25, -1.35);
  assert.equal(throughPane(front, dash, towards(0.2, 0.4, -0.9), sun), 1);
  assert.ok(throughPane(front, dash, towards(0, 1, 0.02), sun) > 0.9);
  assert.ok(throughPane(front, dash, towards(0, 0.2, 1), sun) < 0.1);
});

test('the dashboard keeps a low sun off what lies under it and leaves the hands and its own top in the light', () => {
  const floor = at(0.15, -0.37, -0.85), ahead = towards(0, 0.44, -0.89), { shine, rough } = OPENINGS.soft;
  assert.ok(throughPane(front, floor, ahead, sun) > 0.9);
  for (const soft of [sun, OPENINGS.soft.lamp, shine + rough * 0.62 ** 2]) assert.equal(overDash(floor, ahead, soft), 0);
  for (const lit of [hand, at(-0.2, -0.26, -0.55), at(0.34, -0.25, -1.35), at(0, -0.2, -1)]) assert.equal(overDash(lit, ahead, sun), 1);
});

test('the shade of the dashboard moves up the cabin without a jump', () => {
  let last = Number.NaN, lit = 0, dark = 0;
  for (let turn = 0; turn < Math.PI / 2; turn += 0.002) {
    const share = overDash(at(0.1, -0.35, -0.6), towards(0, Math.sin(turn), -Math.cos(turn)), sun);
    if (Number.isFinite(last)) assert.ok(Math.abs(share - last) < 0.35, `${turn}: ${last} to ${share}`);
    if (share > 0.99) lit++;
    if (share < 0.01) dark++;
    last = share;
  }
  assert.ok(lit > 100 && dark > 100, `${lit} lit, ${dark} dark`);
});

test('a sun behind the car reaches the dashboard past the seats, and the driver, the roof and the shelf throw their shade on it', () => {
  const low = towards(-0.06, 0.32, 0.95), face = (x: number): THREE.Vector3 => at(x, -0.31, -0.85);
  for (const x of [-0.15, 0.4, 0.95]) assert.ok(fromBehind(face(x), low, sun) > 0.95, `${x}`);
  for (const x of [0.09, 0.72]) assert.ok(fromBehind(face(x), low, sun) < 0.05, `${x}`);
  assert.equal(fromBehind(at(0.4, -0.24, -1.4), towards(0, 0.5, 0.85), sun), 0);
  assert.equal(fromBehind(face(0.4), towards(0, 0.02, 1), sun), 0);
  assert.equal(fromBehind(face(0.4), towards(0, 0.4, -0.9), sun), 0);
});

test('the patch of sun moves over the cabin without a jump while the car turns', () => {
  for (const spot of [hand, at(-0.18, -0.2, -0.6), at(0.4, -0.31, -0.85), at(0.09, -0.31, -0.85)]) {
    let last = Number.NaN, lit = 0, dark = 0;
    for (let turn = -Math.PI; turn < Math.PI; turn += 0.002) {
      const share = fromBehind(spot, towards(Math.sin(turn), 0.38, Math.cos(turn)), sun);
      if (Number.isFinite(last)) assert.ok(Math.abs(share - last) < 0.2, `${turn}: ${last} to ${share}`);
      if (share > 0.99) lit++;
      if (share < 0.01) dark++;
      last = share;
    }
    assert.ok(lit > 40 && dark > 1000, `${spot.toArray()}: ${lit} lit, ${dark} dark`);
  }
});

test('the shader carries the same windows, the dashboard and the wheel', () => {
  const text = openingsGlsl([front, left, left], { at: at(0, -0.305, -0.62), axis: at(0, 0.4067, 0.9135) });
  assert.equal(text.split('cabinPane(at, way, soft').length, 4);
  for (let i = 0; i < 3; i++) assert.ok(text.includes(`if (wanted[ ${i} ] > 0.0) open[ ${i} ] = cabinPane(at, way, soft`));
  assert.match(text, /vec3\(0\.0, -0\.305, -0\.62\)/);
  assert.match(text, /float cabinDash\(vec3 at, vec3 way, float soft\)/);
  assert.match(text, /float cabinBehind\(vec3 at, vec3 way, float soft\)/);
  assert.doesNotMatch(text, /NaN|undefined/);
});
