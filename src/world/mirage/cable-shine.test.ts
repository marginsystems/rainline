import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { HELD } from '../../render/pixel-motion.ts';
import { BRIDGE, cableHeight, planBridge } from './bridge-plan.ts';
import { CABLE_LIGHTS, planCableLights } from './cable-lights.ts';
import { buildBridge } from './bridge.ts';
import { CABLE_SHINE, cableLine, cableShine, cableTurnedOut, keepsCableShape } from './cable-shine.ts';
import { createMirageUniforms, finish } from './finish.ts';
import { tileAt } from './place.ts';
import { SKIN } from './steel-skin.ts';

const track = buildTrack(MIRAGE_COAST), shine = cableShine(track, 350), count = (letter: string): number => shine.split(letter).length - 1;

test('the shine of the main cable is whole, every number in it is a float and every name is its own', () => {
  assert.doesNotMatch(shine, /undefined|NaN|Infinity|\[object/);
  for (const [open, close] of [['(', ')'], ['{', '}']] as const) assert.equal(count(open), count(close), open);
  assert.doesNotMatch(shine, /(?<![\w.])\d+(?![\w.])/);
  for (const [, name = ''] of shine.matchAll(/(?:float|vec3) (\w+) =/g)) assert.match(name, /^cable/);
});

test('the shader finds the main cable, all of it and nothing else, without a mark in its corners', () => {
  const plan = planBridge(track), { cable, anchors } = BRIDGE, reach = (cable.radius + cable.band[1]) * 1.45, lit = new Set<string>();
  for (const work of [plan.steel, plan.under]) {
    const geometry = work.geometry(new THREE.Matrix4()), index = geometry.getIndex(), spot = geometry.getAttribute('position'), plate = geometry.getAttribute('aPlate'), member = geometry.getAttribute('aMember');
    assert.ok(index);
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map((k) => index.getX(i + k)), run = corners.reduce((sum, k) => sum + plate.getY(k) / 3, 0);
      if (!corners.every((k) => member.getY(k) === SKIN.plain && plate.getZ(k) <= 0) || run < CABLE_SHINE.run) continue;
      for (const k of corners) {
        assert.ok(Math.hypot(Math.abs(spot.getX(k)) - cable.lateral, spot.getY(k) - cableHeight(spot.getZ(k))) < reach, `${spot.getX(k)} ${spot.getY(k)} ${spot.getZ(k)}`);
        lit.add(`${Math.sign(spot.getX(k))} ${Math.round(spot.getZ(k) / cable.step)}`);
      }
    }
  }
  for (const side of [-1, 1]) for (let step = Math.ceil(anchors[0] / cable.step) + 1; step < anchors[1] / cable.step - 1; step++) assert.ok(lit.has(`${side} ${step}`), `${side} ${step * cable.step}`);
});

function facingAway(geometry: THREE.BufferGeometry): { readonly round: number; readonly wrong: number } {
  const index = geometry.getIndex(), spot = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), plate = geometry.getAttribute('aPlate'), member = geometry.getAttribute('aMember'), triangle = new THREE.Triangle(), face = new THREE.Vector3(), way = new THREE.Vector3();
  let round = 0, wrong = 0;
  if (!geometry.hasAttribute('aPlate') || !geometry.hasAttribute('aMember')) return { round, wrong };
  for (let i = 0; i < (index?.count ?? 0); i += 3) {
    const corners = [0, 1, 2].map((k) => index?.getX(i + k) ?? 0) as [number, number, number];
    if (!corners.every((k) => member.getY(k) === SKIN.plain && plate.getZ(k) <= 0) || !corners.some((k) => plate.getY(k) > CABLE_SHINE.run)) continue;
    triangle.setFromAttributeAndIndices(spot, ...corners).getNormal(face);
    round++;
    if (face.dot(way.fromBufferAttribute(normal, corners[0])) < 0) wrong++;
  }
  return { round, wrong };
}

test('the main cable shows its outside, and the light plan still sees it as it was baked', () => {
  const bridge = buildBridge(track, createMirageUniforms()), frame = bridge.group.children.find((mesh): mesh is THREE.Mesh<THREE.BufferGeometry> => mesh instanceof THREE.Mesh && mesh.geometry instanceof THREE.BufferGeometry && facingAway(mesh.geometry).round > 1000);
  assert.ok(frame);
  const planned = planBridge(track).steel.geometry(new THREE.Matrix4()), spots = frame.geometry.getAttribute('position');
  assert.equal(facingAway(frame.geometry).wrong, 0);
  assert.equal(spots.count, planned.getAttribute('position').count, 'every place that holds stored light is still there');
  bridge.asBaked();
  assert.deepEqual(Array.from(frame.geometry.getIndex()?.array ?? []), Array.from(planned.getIndex()?.array ?? []));
});

test('turning the cable leaves every other plate of the bridge alone', () => {
  const geometry = planBridge(track).steel.geometry(new THREE.Matrix4()), before = geometry.getIndex(), after = cableTurnedOut(geometry), { round } = facingAway(geometry);
  assert.ok(before && after && round > 1000);
  let moved = 0;
  for (let i = 0; i < before.count; i += 3) if (before.getX(i + 1) !== after.getX(i + 1)) moved++;
  assert.equal(moved, round);
  assert.equal(cableTurnedOut(new THREE.BufferGeometry()), null);
});

test('the pools of light lie right under the lamps that stand on the cable', () => {
  const { way, start } = cableLine(track), every = CABLE_LIGHTS.pearlEvery;
  for (const { station, side, y } of planCableLights().filter(({ pearl }) => pearl)) {
    const at = tileAt(track, { station, lateral: side * BRIDGE.cable.lateral, y, size: [1, 1, 1] }), along = (at.x * way.x + at.z * way.z - start) / every;
    assert.ok(Math.abs(along - Math.round(along)) * every < 0.05, `${station}`);
  }
});

test('a lamp lights the steel close to it and burns no hole into the picture', () => {
  const { gain, soft, air: [, above] } = CABLE_SHINE.lamp, { pearlLift, pearlEvery } = CABLE_LIGHTS, { radius } = BRIDGE.cable;
  const top = (along: number): number => above + gain * (pearlLift - radius) / ((pearlLift - radius) ** 2 + along ** 2 + soft) ** 1.5;
  assert.ok(top(0) > top(pearlEvery / 2) * 4 && top(0) < 1.2);
});

test('the cable is round: light on its upper side, dark below, and no scan grain in its edge light', () => {
  const { air: [under, above] } = CABLE_SHINE.lamp;
  assert.ok(under > 0 && above > under * 10);
  assert.ok(shine.includes('cableUp * cableUp') && shine.includes('inverseTransformDirection(nonPerturbedNormal, viewMatrix)'));
});

test('the shine belongs to the night, the edge light to the flame', () => {
  const night = shine.indexOf('if (cableNight > 0.0) {'), fire = shine.indexOf('if (uBlaze.r > 0.0) {');
  assert.ok(shine.includes('cableNight = cableShare * uTurn * uBaked;'));
  assert.ok(night > 0 && shine.indexOf('totalEmissiveRadiance') > night && fire > night && shine.indexOf('* uBlaze') === -1 && shine.indexOf('+= uBlaze *') > fire);
});

test('the main cable keeps its shape in the blur as well as the ropes that hang from it', () => {
  const made = (): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'cable', { lit: shine }), material = keepsCableShape(made());
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  const { fragmentShader } = shader, written = fragmentShader.indexOf('gl_FragColor.a = 1.0 -');
  assert.ok(written > fragmentShader.indexOf('#include <opaque_fragment>') && written > fragmentShader.indexOf('float cableShare ='));
  assert.equal(fragmentShader.split('gl_FragColor.a =').length, 2);
  assert.ok(1 - CABLE_SHINE.held <= HELD.from);
  assert.notEqual(material.customProgramCacheKey(), made().customProgramCacheKey());
});
