import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { sitter, sitters, SITTERS } from './sitters.ts';

const boxOf = (geometry: THREE.BufferGeometry): THREE.Box3 => new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);

test('a seated person is as tall as one, with shoulders wider than the head', () => {
  const size = boxOf(sitter({ at: [0, 0, 0], who: 0 })).getSize(new THREE.Vector3());
  assert.ok(size.y > 0.72 && size.y < 0.88 && size.x > 0.36 && size.x < 0.46, JSON.stringify(size));
});

test('a driver reaches for the wheel, a passenger does not', () => {
  const reach = boxOf(sitter({ at: [0.4, 1, 0], who: 1, hands: [[0.6, 1.4, 0.5], [0.2, 1.4, 0.5]] })), rest = boxOf(sitter({ at: [0.4, 1, 0], who: 1 }));
  assert.ok(Math.abs(reach.max.z - 0.5 - SITTERS.arm.hand) < 0.02 && rest.max.z < 0.2);
});

test('people differ, are coloured in one piece and stay cheap', () => {
  const crowd = sitters(SITTERS.people.map((_, who) => ({ at: [who, 0, 0] as const, who }))), colours = crowd.getAttribute('color');
  assert.ok((crowd.index?.count ?? 0) / 3 < SITTERS.people.length * 600);
  assert.ok(colours.itemSize === 3 && [...colours.array].every((value) => value > 0 && value < 0.6));
  assert.equal(new Set(SITTERS.people.map(({ shirt }) => shirt.join())).size, SITTERS.people.length);
});
