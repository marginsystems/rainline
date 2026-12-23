import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { openModel } from '../../../tools/parcels.ts';
import { blankUniforms, cabinDeclare, cabinFragment, cabinVertex } from './light.ts';
import { paneThrough } from './openings.ts';
import { sheetMarks, TRIM, trimDress } from './trim.ts';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const front = paneThrough('front', [at(-0.57, -0.24, -1.16), at(1.25, -0.24, -1.16), at(1.04, 0.18, -0.44), at(-0.36, 0.18, -0.44)]);
const cells = Array.from({ length: TRIM.cells }, (_, i) => [0, 0, i / 10, i / 10]);

test('the model says where each picture lies on the sheet', () => {
  const trim = openModel(readFileSync('public/models/cockpit.glb')).head.materials?.find((material) => 'name' in material && material.name === 'Trim');
  assert.ok(trim && 'extras' in trim && typeof trim.extras === 'object' && trim.extras);
  const marks = sheetMarks({ name: 'Trim', userData: { ...trim.extras } });
  assert.equal(marks.cells.length, TRIM.cells);
  assert.equal(marks.cells[0]?.z, 0);
  for (const { x, y, z, w } of marks.cells.slice(1)) assert.ok(z > 0 && w > 0 && x >= 0 && y >= 0 && x + z <= 1 && y + w <= 1);
});

test('a model without its marks is an error, not a cabin in one colour', () => {
  assert.throws(() => sheetMarks({ name: 'Trim', userData: {} }), /Trim/);
  assert.throws(() => sheetMarks({ name: 'Trim', userData: { cells: cells.slice(1), bump: 1 } }), /Trim/);
  assert.throws(() => sheetMarks({ name: 'Trim', userData: { cells } }), /Trim/);
  assert.equal(sheetMarks({ name: 'Trim', userData: { cells, bump: 1.5 } }).bump, 1.5);
});

test('one shader draws leather, metal, lamps and needles', () => {
  const lamps = { uLamps: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector2() } }, dress = trimDress(sheetMarks({ name: 'Trim', userData: { cells, bump: 1.5 } }), new THREE.Texture(), lamps), { standard } = THREE.ShaderLib;
  const vertex = cabinVertex(standard.vertexShader, dress), fragment = cabinFragment(standard.fragmentShader, { panes: [front, front, front], declare: cabinDeclare([front, front, front], { at: at(0, 0, 0), axis: at(0, 0, 1) }), chunk: THREE.ShaderChunk.lights_fragment_begin }, dress);
  assert.ok(vertex.includes(`uniform vec4 uCells[ ${TRIM.cells} ];`) && vertex.includes('_tint') && vertex.includes('_look'));
  assert.equal(fragment.split('textureGrad(').length, 3);
  for (const text of [vertex, fragment]) assert.doesNotMatch(text, /NaN|undefined/);
  assert.equal(dress.uniforms?.['uLamps'], lamps.uLamps);
  assert.equal(Object.keys(blankUniforms()).some((name) => name in (dress.uniforms ?? {})), false);
});
