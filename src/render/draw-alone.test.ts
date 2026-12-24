import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { drawAlone } from './draw-alone.ts';
import { keepOut, letIn } from './layer-hold.ts';

const part = (name: string): THREE.Mesh => Object.assign(new THREE.Mesh(), { name });

function scene() {
  const root = new THREE.Scene(), day = new THREE.Group(), night = new THREE.Group(), sun = new THREE.DirectionalLight(), lamp = new THREE.PointLight();
  const road = part('road'), tower = part('tower'), shop = part('shop');
  road.layers.set(1);
  day.add(road, sun);
  night.add(tower, shop, lamp);
  night.visible = false;
  root.add(day, night);
  return { root, day, night, sun, lamp, road, tower, shop };
}

const drawn = (root: THREE.Object3D): string[] => {
  const names: string[] = [];
  root.traverseVisible((object) => { if (object.layers.mask !== 0 && (object instanceof THREE.Mesh || object instanceof THREE.Light)) names.push(object.name || object.type); });
  return names;
};

test('only the wanted parts are drawn, also hidden ones, with no lamp that was off', () => {
  const { root, tower } = scene();
  let seen: string[] = [];
  drawAlone(root, [tower], () => {
    seen = drawn(root);
    assert.equal(tower.frustumCulled, false);
  });
  assert.deepEqual(seen, ['DirectionalLight', 'tower']);
});

test('everything is as it was afterwards, also when drawing fails', () => {
  const { root, night, lamp, road, tower, shop } = scene();
  keepOut(tower);
  const state = (): unknown => [night.visible, lamp.layers.mask, road.layers.mask, tower.layers.mask, shop.layers.mask, tower.frustumCulled];
  const before = state();
  assert.throws(() => { drawAlone(root, [tower], () => { throw new Error('lost'); }); });
  assert.deepEqual(state(), before);
  letIn(tower);
  assert.equal(tower.layers.mask, 1);
});

test('a part that is kept out of the picture is drawn in its own layers', () => {
  const { root, road } = scene();
  keepOut(road);
  let mask = 0;
  drawAlone(root, [road], () => { mask = road.layers.mask; });
  assert.deepEqual([mask, road.layers.mask], [2, 0]);
  letIn(road);
});
