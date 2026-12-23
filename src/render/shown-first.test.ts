import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createShownFirst, SHOWN_FIRST } from './shown-first.ts';

const later = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const part = (name: string, material = new THREE.MeshStandardMaterial()): THREE.Mesh => Object.assign(new THREE.Mesh(new THREE.BufferGeometry(), material), { name });

function world() {
  const root = new THREE.Group(), day = new THREE.Group(), night = new THREE.Group();
  const road = part('road'), body = part('body'), lens = part('lens');
  lens.visible = false;
  body.add(lens);
  day.add(road, body, new THREE.PointLight());
  night.visible = false;
  root.add(day, night);
  return { root, night };
}

function watch() {
  const asked: string[][] = [], lights: THREE.Object3D[][] = [], finish: (() => void)[] = [];
  const compile = (selection: THREE.Object3D): Promise<void> => {
    const names: string[] = [], lit: THREE.Object3D[] = [];
    selection.traverse((object) => names.push(object.name));
    selection.traverseVisible((object) => { if (object instanceof THREE.Light) lit.push(object); });
    asked.push(names);
    lights.push(lit);
    return new Promise((resolve) => finish.push(resolve));
  };
  return { asked, lights, finish, compile };
}

test('what is on screen is prepared first, and brings no lights of its own to the scene it is in', async () => {
  const { root, night } = world(), { asked, lights, finish, compile } = watch(), shownFirst = createShownFirst(compile);
  night.add(part('tower'));
  const ready = shownFirst.prepare(root);
  assert.deepEqual(asked, [['road', 'body']]);
  assert.deepEqual(lights, [[]]);
  finish[0]?.();
  await ready;
  assert.equal(asked.length, 1);
});

test('hidden pieces follow while the game draws, a few materials at a time', async () => {
  const { root, night } = world(), { asked, finish, compile } = watch(), shownFirst = createShownFirst(compile), shared = new THREE.MeshStandardMaterial();
  night.add(part('tower', shared), ...Array.from({ length: SHOWN_FIRST.batch }, (_, i) => part(`shop ${i}`)), part('bridge', shared));
  void shownFirst.prepare(root);
  shownFirst.step();
  shownFirst.step();
  assert.deepEqual(asked.slice(1), [['lens', 'tower', 'bridge', 'shop 0']]);
  finish[1]?.();
  await later();
  shownFirst.step();
  assert.deepEqual(asked[2], ['shop 1', 'shop 2']);
  finish[2]?.();
  await later();
  shownFirst.step();
  assert.equal(asked.length, 3);
});

test('a second call prepares what is shown now and queues only pieces it has not met', async () => {
  const { root, night } = world(), { asked, finish, compile } = watch(), shownFirst = createShownFirst(compile);
  void shownFirst.prepare(root);
  night.add(part('late'));
  void shownFirst.prepare(root);
  assert.deepEqual(asked, [['road', 'body'], ['road', 'body']]);
  for (let i = 2; i < 5; i++) {
    shownFirst.step();
    finish[i]?.();
    await later();
  }
  assert.deepEqual(asked.slice(2), [['late'], ['lens']]);
});

test('after a course change the hidden pieces of the new course go before what is left of the old one', async () => {
  const old = world(), next = world(), { asked, finish, compile } = watch(), shownFirst = createShownFirst(compile);
  old.night.add(...Array.from({ length: SHOWN_FIRST.batch * 2 }, (_, i) => part(`old ${i}`)));
  next.night.add(part('new'));
  void shownFirst.prepare(old.root);
  void shownFirst.prepare(next.root);
  shownFirst.step();
  assert.deepEqual(asked[2], ['lens', 'new']);
  finish[2]?.();
  await later();
  shownFirst.step();
  assert.deepEqual(asked[3], ['lens', 'old 0', 'old 1']);
});

test('a hidden piece that fails to compile does not stop the ones after it', async (context) => {
  const error = context.mock.method(console, 'error', () => undefined), { root, night } = world(), asked: number[] = [];
  night.add(...Array.from({ length: SHOWN_FIRST.batch * 2 }, (_, i) => part(`shop ${i}`)));
  const shownFirst = createShownFirst((selection) => {
    let count = 0;
    selection.traverse(() => { count++; });
    asked.push(count);
    return asked.length === 2 ? Promise.reject(new Error('no link')) : Promise.resolve();
  });
  await shownFirst.prepare(root);
  for (let i = 0; i < 4; i++) {
    shownFirst.step();
    await later();
  }
  assert.equal(asked.length, 4);
  assert.equal(error.mock.callCount(), 1);
});
