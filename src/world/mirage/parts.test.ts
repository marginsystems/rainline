import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { boxShape, type Part, partField, partMark, PARTS } from './parts.ts';

const part: Part = { x: 0, y: 0, z: 0, yaw: 0, size: [1, 1, 1], colour: [0.1, 0.1, 0.1] }, { near, spread, courses, louvre, unit } = PARTS;

test('every kind of part keeps to its own range of marks', () => {
  for (let i = 0; i < 400; i++) {
    const far = partMark(part, i), beside = partMark({ ...part, near: true }, i), stone = partMark({ ...part, courses: true }, i), wood = partMark({ ...part, near: true, louvre: true }, i), cooler = partMark({ ...part, near: true, unit: true }, i);
    assert.ok(far >= 0 && far < spread && beside >= near && beside < near + spread);
    assert.ok(stone >= courses.from && stone < courses.from + spread && wood >= louvre.from && wood < louvre.from + spread && cooler >= unit.from);
  }
  assert.ok(near + spread <= courses.from && courses.from + spread <= louvre.from && louvre.from + spread <= unit.from);
});

test('a cooling unit has a dark round guard that fits on its front, and its rings melt before they are thinner than a pixel', () => {
  const { size: [wide, high], fan: [across, up], round, ring, shell, guard, melts } = unit;
  assert.ok(Math.abs(across) + round < wide / 2 && Math.abs(up) + round < high / 2 && ring < round / 5);
  assert.ok(shell < 0.7 && guard[0] < guard[1] && guard[1] < 0.5 && melts[1] <= 1);
});

test('a wooden shutter is faded paint with slats, and no slat is drawn thinner than a pixel', () => {
  const { lift, faded, shade, worn, melts } = louvre;
  assert.ok(lift > 1 && Math.max(...faded) < 0.1 && worn[0] - worn[1] > 0.5);
  assert.ok(shade[0] < shade[1] && melts[0] < melts[1] && melts[1] <= 1);
});

test('every part carries its place along the street, and none when nobody asks for it', () => {
  const part: Part = { x: 1, y: 2, z: 3, yaw: 0, size: [2, 1, 1], colour: [1, 1, 1], near: true }, seatsOf = (field: THREE.InstancedMesh): number[] => [...field.geometry.getAttribute('aSeat').array];
  assert.deepEqual(seatsOf(partField([part, part], new THREE.MeshStandardMaterial(), boxShape(), 'trim')), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(seatsOf(partField([part], new THREE.MeshStandardMaterial(), boxShape(), 'trim', ({ x, size }) => [950 + x, size[0], 1, 0.25])), [951, 2, 1, 0.25]);
});
