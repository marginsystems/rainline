import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createBoostFeel } from '../boost-feel.ts';
import { createExhaustEmbers, EMBERS } from './exhaust-embers.ts';
import { FIRE } from './exhaust-backfire.ts';

const FRAME = 1 / 60;

function rig() {
  const outlets = [-0.091, 0.091].map((side) => {
    const outlet = new THREE.Object3D();
    outlet.position.set(side, 0.4, -2.02);
    return outlet;
  });
  let seed = 7;
  const embers = createExhaustEmbers(outlets, () => (seed = (seed * 16807) % 2147483647) / 2147483647), [mesh] = embers.sparks;
  assert.ok(mesh && mesh.material instanceof THREE.ShaderMaterial);
  const { material } = mesh, born = mesh.geometry.getAttribute('aBorn'), drift = mesh.geometry.getAttribute('aDrift'), from = mesh.geometry.getAttribute('aFrom');
  const alive = (): number => {
    const now: number = material.uniforms['uClock']?.value;
    return Array.from({ length: EMBERS.most }, (_, i) => drift.getZ(i) > 0 && now - born.getX(i) < drift.getZ(i)).filter(Boolean).length;
  };
  return { embers, mesh, material, from, alive, feel: createBoostFeel() };
}

test('a few embers fly when the nitrous lights, fewer while it burns and none after it', () => {
  const { embers, mesh, alive, feel } = rig();
  embers.update(feel, [], 50, FRAME);
  assert.equal(mesh.visible, false);
  const counts: number[] = [];
  for (let tick = 0; tick < 90; tick++) {
    feel.step(true, 1, FRAME);
    embers.update(feel, [], 50, FRAME);
    counts.push(alive());
  }
  assert.equal(mesh.visible, true);
  assert.ok((counts[1] ?? 0) >= EMBERS.burst - 2 && Math.max(...counts) < EMBERS.most / 2);
  const steady = counts.slice(45);
  assert.ok(Math.max(...steady) <= 8 && Math.min(...steady) >= 1);
  for (let tick = 0; tick < 40; tick++) {
    feel.step(false, 0, FRAME);
    embers.update(feel, [], 50, FRAME);
  }
  assert.equal(alive(), 0);
  assert.equal(mesh.visible, false);
});

test('embers leave both pipes behind the tips and are drawn over the fire', () => {
  const { embers, mesh, material, from, feel } = rig();
  for (let tick = 0; tick < 60; tick++) {
    feel.step(true, 1, FRAME);
    embers.update(feel, [], 50, FRAME);
  }
  const sides = new Set(Array.from({ length: EMBERS.burst }, (_, i) => from.getX(i).toFixed(3)));
  assert.deepEqual([...sides].sort(), ['0.000', '0.182']);
  assert.ok(from.getZ(0) < 0);
  assert.ok(mesh.renderOrder > FIRE.renderOrder && material.depthWrite && material.blending === THREE.AdditiveBlending);
});

test('a reset clears them and a car without outlets has none', () => {
  const { embers, mesh, feel } = rig();
  feel.step(true, 1, FRAME);
  embers.update(feel, [], 50, FRAME);
  embers.reset();
  assert.equal(mesh.visible, false);
  const none = createExhaustEmbers([]);
  none.update(feel, [0], 50, FRAME);
  assert.deepEqual(none.sparks, []);
});

test('a lift-off burst throws three to eight sparks from its own pipe and some of them hit the road', () => {
  const { embers, mesh, material, from, alive, feel } = rig(), drift = mesh.geometry.getAttribute('aDrift');
  embers.update(feel, [1], 40, FRAME);
  const [fewest, most] = EMBERS.pop.count, count = alive();
  assert.ok(count >= fewest && count <= most, `${count}`);
  for (let i = 0; i < count; i++) assert.ok(Math.abs(from.getX(i) - 0.182) < 1e-6);
  const floor: number = material.uniforms['uFloor']?.value;
  assert.ok(Array.from({ length: count }, (_, i) => drift.getY(i) * drift.getZ(i)).some((fall) => fall < floor));
  for (let tick = 0; tick < 60; tick++) embers.update(feel, [], 40, FRAME);
  assert.equal(mesh.visible, false);
});
