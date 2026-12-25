import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { evenNormals, evenPanes } from './car-pane.ts';

const ROUND = { radius: 1, steps: 24 } as const;

test('a bent pane that came in flat pieces mirrors like one piece of glass', () => {
  const pane = new THREE.CylinderGeometry(ROUND.radius, ROUND.radius, 1, ROUND.steps, 1, true).toNonIndexed(), place = pane.getAttribute('position'), way = pane.getAttribute('normal'), at = new THREE.Vector3(), out = new THREE.Vector3();
  pane.computeVertexNormals();
  assert.equal(evenNormals(pane), place.count);
  for (let i = 0; i < place.count; i++) {
    at.fromBufferAttribute(place, i).setY(0).normalize();
    assert.ok(out.fromBufferAttribute(way, i).dot(at) > 0.998, `${i}: ${out.toArray()}`);
  }
});

test('an edge stays an edge, and a side that is wound the other way is smoothed along its own normal', () => {
  const box = new THREE.BoxGeometry(), before = [...box.getAttribute('normal').array], order = box.getIndex();
  evenNormals(box);
  assert.deepEqual([...box.getAttribute('normal').array].map((value) => Math.round(value * 1e6) / 1e6 + 0), before.map((value) => value + 0));
  assert.ok(order);
  for (let i = 0; i < order.count; i += 3) {
    const [first, last] = [order.getX(i), order.getX(i + 2)];
    order.setX(i, last);
    order.setX(i + 2, first);
  }
  evenNormals(box);
  assert.deepEqual([...box.getAttribute('normal').array].map((value) => Math.round(value * 1e6) / 1e6 + 0), before.map((value) => value + 0));
});

test('only the named finishes of a car are smoothed', () => {
  const car = new THREE.Group(), part = (name: string): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name }));
  car.add(part('Glass'), part('Paint'));
  assert.equal(evenPanes(car, ['Glass']), 24);
  assert.equal(evenPanes(car, ['Chrome']), 0);
});
