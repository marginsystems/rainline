import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FLORA, speciesNames } from './flora.ts';
import { bodyOf, FLORA_LEVELS, growCards, LEAF_CUT, LEVEL_GLSL, LEVEL_NAMES, levelCuts, levelHues, reachCrown, ROUNDED, roundOut, shapeLevels, swell, turnOut } from './flora-levels.ts';
import type { Kit, KitMesh } from './kit.ts';

const close = (value: number, wanted: number): void => assert.ok(Math.abs(value - wanted) < 1e-5, `${value} is not ${wanted}`);

function cards(spots: readonly (readonly [number, number, number])[], size: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry(), corners = spots.flatMap(([x, y, z]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a = 0, b = 0]) => [x + a * size / 2, y + b * size / 2, z])), count = spots.length * 4;
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(Array.from({ length: count }, () => [0, 0, 127]).flat()), 3, true));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(count * 4).fill(255), 4, true));
  return geometry.setIndex(spots.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)));
}

const part = (material: string, geometry: THREE.BufferGeometry): KitMesh => ({ material, geometry });
const highest = (geometry: THREE.BufferGeometry): number => {
  geometry.computeBoundingBox();
  return geometry.boundingBox?.max.y ?? 0;
};

test('every plant has a look for each of its versions and the nearest one stays as it was made', () => {
  assert.deepEqual(Object.keys(FLORA_LEVELS).sort(), speciesNames().sort());
  assert.equal(FLORA.levels, LEVEL_NAMES);
  for (const looks of Object.values(FLORA_LEVELS)) {
    assert.equal(looks.length, LEVEL_NAMES.length);
    const [near] = looks;
    assert.ok(near && [near.leaf, near.foot, near.top, near.tall, ...near.hues.flat()].every((value) => value === 1));
    for (const { cut, blur, hues, leaf, foot, top, tall } of looks) {
      assert.ok(cut.every((value) => value > 0 && value < 1) && blur[1] > blur[0], 'the cut softens as the picture gets smaller');
      assert.ok([...hues.flat(), foot, top, tall].every((value) => value > 0.5 && value < 1.9) && leaf < 2.5);
    }
  }
});

test('leaf cards grow about their own middle and long ones stay', () => {
  const geometry = cards([[0, 1, 0], [3, 1, 0]], 1), positions = geometry.getAttribute('position'), index = geometry.getIndex();
  assert.ok(index);
  growCards(positions, index, 1.5, 2);
  close(positions.getX(0), -0.75);
  close(positions.getX(5), 3.75);
  close(positions.getY(2), 1.75);
  growCards(positions, index, 2, 1);
  close(positions.getX(0), -0.75);
});

test('a crown widens from its foot to its top and stretches upward from its foot', () => {
  const positions = new THREE.BufferAttribute(new Float32Array([1, 0, 0, 1, 2, 0, 1, 4, 1]), 3);
  swell(positions, { foot: 1, top: 2, tall: 1.5 }, { base: 2, high: 4 });
  close(positions.getX(0), 1);
  close(positions.getX(1), 1);
  close(positions.getX(2), 2);
  close(positions.getZ(2), 2);
  close(positions.getY(0), 0);
  close(positions.getY(2), 5);
});

test('a trunk that ends below the crown is stretched into it and a long one is left alone', () => {
  const short = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 1, 0]), 3), long = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 5, 0]), 3);
  for (const trunk of [short, long]) reachCrown(trunk, { base: 1.2, high: 5.2 });
  close(short.getY(1), 2.2);
  close(long.getY(1), 5);
});

test('cards that show their dark side are turned to face the way they are lit', () => {
  const geometry = cards([[0, 0, 0], [2, 0, 0]], 1), index = geometry.getIndex();
  assert.ok(index);
  index.setX(1, 2);
  index.setX(2, 1);
  turnOut(geometry);
  assert.deepEqual([...index.array], [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
});

test('shaping a plant marks each version and leaves the nearest one untouched', () => {
  const pieces = LEVEL_NAMES.map((level): [string, KitMesh[]] => [`olive-a-${level}`, [part('leaf', cards([[1, 2, 0], [-1, 4, 0]], 0.5)), part('wood', cards([[0, 0.25, 0]], 0.5))]]), kit: Kit = new Map(pieces), near = pieces[0]?.[1][0]?.geometry, before = [...near?.getAttribute('position').array ?? []];
  shapeLevels('olive', kit);
  assert.deepEqual([...near?.getAttribute('position').array ?? []], before);
  pieces.forEach(([, [leaf, wood]], level) => {
    assert.ok(leaf && wood);
    close(leaf.geometry.getAttribute('color').getW(0), level / (LEVEL_NAMES.length - 1));
    close(leaf.geometry.getAttribute('color').getX(0), 1);
    if (level > 0) assert.ok(highest(wood.geometry) > 1.75, 'the trunk reaches the crown');
  });
  assert.ok(highest(pieces[2]?.[1][0]?.geometry ?? new THREE.BufferGeometry()) > highest(near ?? new THREE.BufferGeometry()));
});

test('leaves are lit as one round crown: their normals lean away from its middle and keep their length', () => {
  const geometry = cards([[2, 4, 0], [-2, 4, 0], [0, 6, 0]], 0.2), normals = geometry.getAttribute('normal'), body = bodyOf(new THREE.Box3(new THREE.Vector3(-2, 2, -2), new THREE.Vector3(2, 6, 2)));
  assert.deepEqual(body, { middle: [0, 4, 0], half: [2, 2, 2] });
  roundOut(geometry, body, 0.6);
  assert.ok(normals.getX(0) > 0.7 && normals.getX(4) < -0.7 && normals.getY(8) > 0.7);
  for (let i = 0; i < normals.count; i++) assert.ok(Math.abs(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) - 1) < 0.02 && normals.getZ(i) > 0.3, 'a card keeps some of its own way');
});

test('twigs, and plants without a crown, keep the normals they were made with', () => {
  const twig = cards([[2, 4, 0]], 0.2), colour = twig.getAttribute('color'), body = bodyOf(new THREE.Box3(new THREE.Vector3(-2, 2, -2), new THREE.Vector3(2, 6, 2))), before = [...twig.getAttribute('normal').array];
  for (let i = 0; i < colour.count; i++) colour.setZ(i, 0);
  roundOut(twig, body, 0.6);
  assert.deepEqual([...twig.getAttribute('normal').array], before);
  const blade = cards([[2, 4, 0]], 0.2);
  roundOut(blade, body, ROUNDED.grass);
  assert.deepEqual([...blade.getAttribute('normal').array], before);
  assert.deepEqual(Object.keys(ROUNDED).sort(), speciesNames().sort());
  assert.ok(Object.values(ROUNDED).every((share) => share >= 0 && share < 0.8));
});

test('a leaf that lies in the middle of its crown never ends up without a normal', () => {
  const geometry = cards([[0, 4, 0]], 0), body = bodyOf(new THREE.Box3(new THREE.Vector3(-2, 2, -2), new THREE.Vector3(2, 6, 2)));
  roundOut(geometry, body, 0.6);
  close(geometry.getAttribute('normal').getZ(0), 1);
});

test('the shader reads one cut and two colours per version', () => {
  assert.equal(levelCuts('scrub').value.length, LEVEL_NAMES.length);
  const hues = levelHues('scrub').value, [, , far] = FLORA_LEVELS.scrub;
  assert.equal(hues.length, LEVEL_NAMES.length * 2);
  assert.deepEqual([hues[2]?.toArray(), hues[6]?.toArray()], [far?.hues[0], far?.hues[1]]);
  const cut = LEVEL_GLSL.cut('vTone.a');
  for (const text of ['int cutLevel = int(vTone.a * 3.0 + 0.5);', 'textureSize(map, 0)', `diffuseColor.a *= ${LEAF_CUT} /`]) assert.ok(cut.includes(text), text);
  assert.ok(LEVEL_GLSL.hue.includes('uLevelHue[cutLevel + 4]') && LEVEL_GLSL.huePars.includes('[8]') && LEVEL_GLSL.cutPars.includes('[4]'));
});
