import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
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

test('a tyre mark fades towards its edges and has ribs and patches', () => {
  const { object } = new SkidMarks(1), across = object.geometry.getAttribute('aAcross'), { material } = object;
  assert.ok(material instanceof THREE.MeshBasicMaterial);
  assert.deepEqual([0, 1, 2, 3].map((corner) => across.getX(corner)), [0, 1, 0, 1]);
  const { vertexShader, fragmentShader } = THREE.ShaderLib.basic, shader = { vertexShader, fragmentShader, uniforms: {} };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.ok(shader.vertexShader.includes('vAcross = aAcross;'));
  assert.ok(shader.fragmentShader.indexOf('rubberPatch(vRoad') > shader.fragmentShader.indexOf('#include <color_fragment>'));
  assert.equal(material.forceSinglePass, true);
});

test('skid geometry draws only written segments while staying visible for warm-up and resets drawRange on clear', () => {
  const skids = new SkidMarks(1);
  assert.equal(skids.object.visible, true);
  assert.equal(skids.object.geometry.drawRange.count, 0);

  skids.mark(0, 0, 0, 0.8);
  assert.equal(skids.object.geometry.drawRange.count, 0);

  skids.mark(0, 0, 1, 0.8);
  assert.equal(skids.object.geometry.drawRange.count, 6);

  skids.mark(0, 0, 2, 0.8);
  assert.equal(skids.object.geometry.drawRange.count, 12);

  for (let i = 3; i <= SKID.segments + 5; i++) skids.mark(0, 0, i, 0.8);
  assert.equal(skids.object.geometry.drawRange.count, SKID.segments * 6);

  skids.clear();
  assert.equal(skids.object.visible, true);
  assert.equal(skids.object.geometry.drawRange.count, 0);
});
