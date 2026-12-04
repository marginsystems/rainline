import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balconyProps, windowRoom } from './town-rooms.ts';
import type { AddPart, ArchitecturePart } from './town-architecture.ts';

function capture(): { parts: ArchitecturePart[]; add: AddPart } {
  const parts: ArchitecturePart[] = [];
  return { parts, add: (kind, x, y, z, size, tint) => parts.push({ kind, x, y, z, size, tint, yaw: 0 }) };
}

test('home windows contain furniture and alternating curtain folds behind their glazing', () => {
  const { parts, add } = capture();
  windowRoom(add, { x: 0, y: 1.55, width: 2.6, height: 1.8, retail: false, variant: 3 });
  const glazing = parts.find((part) => part.kind === 'window');
  assert.ok(glazing);
  const folds = parts.filter((part) => part.kind === 'metal' && part.size[2] === 0.092 && part.z < glazing.z);
  assert.equal(folds.length, 10);
  assert.equal(new Set(folds.map((part) => part.z)).size, 2);
  assert.ok(folds.every((part) => part.z + part.size[2] / 2 < glazing.z));
  assert.ok(parts.some((part) => part.size[2] === 0.39 && part.z < glazing.z));
});

test('store windows show stock on shelves and a light behind the glass', () => {
  const { parts, add } = capture();
  windowRoom(add, { x: 0, y: 1.7, width: 3.4, height: 2.2, retail: true, variant: 1 });
  assert.equal(parts.filter((part) => part.size[1] === 0.067).length, 2);
  assert.ok(parts.some((part) => part.kind === 'lit' && part.z < 0.73));
});

test('planters and furniture fit inside a full-depth balcony', () => {
  const { parts, add } = capture();
  balconyProps(add, 0, 0, 2.9, 1.65, 0);
  assert.ok(parts.length > 8);
  for (const part of parts) {
    assert.ok(Math.abs(part.x) + part.size[0] / 2 < 2.9 / 2);
    assert.ok(part.z + part.size[2] / 2 < 1.65);
  }
});
