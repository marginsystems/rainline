import assert from 'node:assert/strict';
import { test } from 'node:test';
import type * as THREE from 'three';
import { SKID, SkidMarks } from './skid-marks.ts';

test('skid starts with full tyre width perpendicular to travel and skips teleport jumps', () => {
  const skids = new SkidMarks(2);
  const positions = skids.object.geometry.getAttribute('position') as THREE.BufferAttribute;
  skids.mark(0, 0, 0, 0.8);
  skids.mark(0, 0, 1, 0.8);

  const startWidth = Math.hypot((positions.array[0] ?? 0) - (positions.array[3] ?? 0), (positions.array[2] ?? 0) - (positions.array[5] ?? 0));
  assert.ok(Math.abs(startWidth - SKID.width) < 1e-5, `expected full tyre width ${SKID.width}, got ${startWidth}`);

  const beforeJump = positions.version;
  skids.mark(0, 0, 25, 0.8);
  assert.equal(positions.version, beforeJump);

  skids.mark(0, 0, 26, 0.8);
  assert.ok(positions.version > beforeJump);
  assert.ok(Math.abs((positions.array[14] ?? 0) - 25) < 1e-5, `expected new segment anchored at 25, got ${positions.array[14]}`);
});
