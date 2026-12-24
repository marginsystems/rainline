import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import type { Drawn } from './draw-alone.ts';
import { createShadowTwins, createSheets, LampsOf, partsIn, passMaterials, wearingAll } from './twin-materials.ts';
import type { Selection } from './warm-up.ts';

const box = (material: THREE.Material | THREE.Material[], castShadow = true): THREE.Mesh => Object.assign(new THREE.Mesh(new THREE.BufferGeometry(), material), { castShadow });
const depthOf = ({ parts }: Selection): THREE.MeshDepthMaterial[] => parts.map(({ material }) => {
  assert.ok(material instanceof THREE.MeshDepthMaterial);
  return material;
});

test('each part that casts a shadow gets the depth material the shadow map will ask for', () => {
  const map = new THREE.Texture(), twins = createShadowTwins(), leaf = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, alphaToCoverage: true }), wall = new THREE.MeshStandardMaterial();
  const selection = twins([box(leaf), box(wall), box(new THREE.MeshStandardMaterial(), false), box([wall, leaf])]);
  assert.deepEqual(depthOf(selection).map(({ side, alphaTest }) => [side, alphaTest]), [[THREE.DoubleSide, 0.5], [THREE.BackSide, 0], [THREE.BackSide, 0], [THREE.DoubleSide, 0.5]]);
  assert.equal(depthOf(selection)[0]?.map, map);
  assert.equal(depthOf(twins([box(wall)]))[0], depthOf(selection)[1]);
});

test('a part with its own depth material keeps it, set up the way the shadow map sets it up', () => {
  const own = new THREE.MeshDepthMaterial(), fern = box(new THREE.MeshStandardMaterial({ side: THREE.BackSide, alphaTest: 0.3 }));
  fern.customDepthMaterial = own;
  assert.equal(depthOf(createShadowTwins()([fern]))[0], own);
  assert.deepEqual([own.side, own.alphaTest], [THREE.FrontSide, 0.3]);
});

test('a twin is the same part in another material: its shape counts, and the part itself is left as it was', () => {
  const material = new THREE.MeshStandardMaterial(), crowd = new THREE.InstancedMesh(new THREE.BufferGeometry(), material, 4), normal = new THREE.MeshNormalMaterial();
  const drawn: Drawn[] = [crowd, new THREE.Points()], [twin] = wearingAll(drawn, normal).parts;
  assert.ok(twin instanceof THREE.InstancedMesh);
  assert.deepEqual([twin.isInstancedMesh, twin.geometry === crowd.geometry, twin.material === normal, crowd.material === material], [true, true, true, true]);
  assert.equal(wearingAll(drawn, normal).parts.length, 1);
});

test('the shadow map knows the lamps of the world but none of its fog', () => {
  const world = new THREE.Scene(), lamp = new THREE.PointLight(), dark = new THREE.PointLight(), seen: THREE.Object3D[] = [];
  world.fog = new THREE.FogExp2(0xffffff, 0.1);
  dark.visible = false;
  world.add(lamp, dark, box(new THREE.MeshStandardMaterial()));
  const lamps = new LampsOf(world);
  lamps.traverseVisible((object) => { seen.push(object); });
  assert.deepEqual([seen, lamps.fog], [[lamp], null]);
});

test('the materials of a full-screen pass are found, and only those it draws with', () => {
  const one = new THREE.ShaderMaterial(), two = new THREE.ShaderMaterial(), ao = new GTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 2, 2);
  assert.deepEqual(passMaterials({ one, blurs: [two], plain: new THREE.MeshBasicMaterial(), size: 3 }), [one, two]);
  assert.deepEqual(passMaterials(ao), [ao.gtaoMaterial, ao.pdMaterial]);
  const [sheet] = createSheets()([one]).parts;
  assert.deepEqual([sheet?.material === one, Object.keys(sheet?.geometry.attributes ?? {})], [true, ['position', 'uv']]);
});

test('parts are found at any depth, also from a selection', () => {
  const root = new THREE.Group(), inner = new THREE.Group(), part = box(new THREE.MeshStandardMaterial());
  inner.add(part);
  root.add(inner, new THREE.PointLight());
  assert.deepEqual(partsIn(root), [part]);
  assert.deepEqual(partsIn(wearingAll([part], part.material instanceof THREE.Material ? part.material : new THREE.Material())).length, 1);
});
