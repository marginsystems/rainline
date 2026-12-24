import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createMirageUniforms } from './finish.ts';
import { planGround, planVapour, PUFFS } from './launch-puffs.ts';
import { buildSmoke, createSmokeLight, puffGeometry, SMOKE } from './launch-smoke.ts';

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

test('steam starts crisp and softens with age, and the vapour of the tanks stays as soft as it was', () => {
  const { vertexShader, fragmentShader } = buildSmoke('steam', planGround(), light, createMirageUniforms(), 0).mesh.material, { blur, over, rim } = SMOKE.soft.steam;
  assert.ok(blur[0] < blur[1] && over[0] < over[1] && rim < SMOKE.soft.rim[0]);
  assert.ok(vertexShader.includes(`smoothstep(${over[0].toFixed(1)}, ${over[1].toFixed(1)}, age)`));
  assert.ok(fragmentShader.includes(`uSoft > 0.5 ? ${SMOKE.soft.blur} : mix(${blur.join(', ')}, vFireWay.w)`));
  assert.equal(fragmentShader.split('texture2D(').length - 1, 2);
});

test('the fire lights the billows from below their crowns, so the folds near the ground stay dark', () => {
  const { fold, high, even, near, far } = SMOKE.fire, { vertexShader } = buildSmoke('steam', planGround(), light, createMirageUniforms(), 0).mesh.material;
  assert.ok(fold[0] < 0.5 && fold[1] === 1 && high[0] < high[1] && even < 0.25);
  assert.ok(vertexShader.includes(`mix(${fold[0]}, 1.0, smoothstep(${high.map((metres) => metres.toFixed(1)).join(', ')}, real.y - ground))`));
  for (const [red, green, blue] of [near, far]) assert.ok(red > green && green > blue);
});
