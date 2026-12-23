import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { readModel } from '../render/models.ts';
import { Driver } from './cabin/driver.ts';
import { panesOf } from './cabin/openings.ts';
import { COCKPIT, meshesByLook, onePerLook } from './cockpit.ts';

const { scene } = await readModel(new Uint8Array(readFileSync(`public/${COCKPIT.url}`)).buffer, ''), looks = meshesByLook(scene);
const KNOWN = ['Trim', 'Stitch', 'Glove', 'Gauges', 'Body', 'MirrorGlass', 'Windscreen', 'SideWindow'];
const FIELDS: Readonly<Record<string, readonly string[]>> = { Trim: ['uv', '_light', '_tint', '_look'], Stitch: ['uv', '_light', '_tint', '_look'], Glove: ['uv', '_light', '_open', '_pull'], Gauges: ['uv', '_light'], Body: ['_tint', '_look'] };

test('the cabin has every look the game dresses, and none it does not know', () => {
  assert.deepEqual([...looks.keys()].toSorted(), KNOWN.toSorted());
  for (const [look, names] of Object.entries(FIELDS)) for (const { name, geometry } of looks.get(look) ?? []) for (const field of ['position', 'normal', ...names]) assert.ok(geometry.getAttribute(field), `${name} has no ${field}`);
});

test('the cabin costs fewer draws than the one before it', () => {
  const meshes = [...looks.values()].flat();
  assert.ok(meshes.length < 24 && onePerLook(meshes).length < 17, `${meshes.length} meshes, ${onePerLook(meshes).length} looks`);
});

test('wheel, hands, needles and windows are where the code looks for them', () => {
  for (const name of ['NeedleMain', 'NeedleLeft', 'NeedleRight', 'HandRight', 'HandLeft']) assert.ok(scene.getObjectByName(name), name);
  assert.doesNotThrow(() => new Driver(scene));
  const [front, left, right] = panesOf(scene);
  assert.ok(front && left && right && front.outward.z < -0.3 && left.outward.x < -0.8 && right.outward.x > 0.8);
  assert.ok([front, left, right].every((pane) => pane.level > 0));
});

test('each look is prepared once', () => {
  const shared = new THREE.MeshBasicMaterial(), other = new THREE.MeshBasicMaterial(), mesh = (material: THREE.Material): THREE.Mesh<THREE.BufferGeometry, THREE.Material> => new THREE.Mesh(new THREE.BufferGeometry(), material);
  assert.equal(onePerLook([mesh(shared), mesh(shared), mesh(other)]).length, 2);
});
