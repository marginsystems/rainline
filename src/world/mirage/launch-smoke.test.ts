import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createMirageUniforms } from './finish.ts';
import { planGround, planVapour, PUFFS } from './launch-puffs.ts';
import { buildSmoke, createSmokeLight, puffGeometry } from './launch-smoke.ts';

const light = createSmokeLight(new THREE.Texture(), new THREE.Texture(), new THREE.Vector3(0, 40, 0), -7);

test('every puff becomes one instance and picks a picture from the sheet', () => {
  const puffs = planGround(), geometry = puffGeometry(puffs), look = geometry.getAttribute('aLook');
  assert.equal(geometry.instanceCount, puffs.length);
  for (const name of ['aFrom', 'aWay', 'aMove', 'aSize', 'aLook']) assert.equal(geometry.getAttribute(name).count, puffs.length);
  const cells = new Set(puffs.map((_, i) => look.getX(i)));
  assert.equal(cells.size, PUFFS.cells);
  assert.ok([...cells].every((cell) => Number.isInteger(cell) && cell >= 0 && cell < PUFFS.cells));
});

test('steam is drawn only while some of it is in the air, vapour as long as the tanks are full', () => {
  const shared = createMirageUniforms(), steam = buildSmoke('steam', planGround(), light, shared, 0), vapour = buildSmoke('vapour', planVapour(), light, shared, 0, true);
  steam.show(steam.from - 1, 1);
  assert.equal(steam.mesh.visible, false);
  steam.show(steam.from + 1, 1);
  assert.equal(steam.mesh.visible, true);
  steam.show(steam.until + 1, 1);
  assert.equal(steam.mesh.visible, false);
  vapour.show(4000, 0.5);
  assert.equal(vapour.mesh.visible, true);
  vapour.show(4000, 0);
  assert.equal(vapour.mesh.visible, false);
});

test('all the smoke shares one light, so one change moves it all', () => {
  const shared = createMirageUniforms(), a = buildSmoke('a', planGround(), light, shared, 0), b = buildSmoke('b', planVapour(), light, shared, 0, true);
  assert.equal(a.mesh.material.uniforms.uFire, b.mesh.material.uniforms.uFire);
  assert.notEqual(a.mesh.material.uniforms.uClock, b.mesh.material.uniforms.uClock);
  assert.equal(a.mesh.material.uniforms.uTurn, shared.uTurn);
});
