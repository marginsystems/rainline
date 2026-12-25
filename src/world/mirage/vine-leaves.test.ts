import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { COAT } from './flora-coat.ts';
import { cardRoots } from './flora-levels.ts';
import { WILD } from './flora-wild.ts';
import { FLORA } from './flora.ts';
import { loadKit } from './kit.ts';
import { cellOf, looseVines, rowYaws, VINE_CELLS, VINE_LEAVES, VINE_ROW } from './vine-leaves.ts';

globalThis.fetch = async (path) => new Response(readFileSync(`public/${String(path)}`));

const WHOLE_NUMBER = /(?<![\w.])\d+(?![\w.\]])/g, NEAR = 1e-3;
const kit = looseVines(await loadKit('mirage/flora/vine.bin')), leaves = [...kit].flatMap(([piece, parts]) => parts.filter(({ material }) => material === 'leaf').map(({ geometry }) => ({ level: piece.split('-')[2] ?? '', geometry })));
const pixelAt = (metres: number): number => 2 * metres * Math.tan(Math.PI / 6) / 1080;

function rectsOf(geometry: THREE.BufferGeometry): number[][] {
  const index = geometry.getIndex(), uvs = geometry.getAttribute('uv'), boxes = new Map<number, THREE.Box2>(), at = new THREE.Vector2();
  assert.ok(index);
  cardRoots(uvs.count, index).forEach((root, i) => { boxes.set(root, (boxes.get(root) ?? new THREE.Box2()).expandByPoint(at.set(uvs.getX(i), uvs.getY(i)))); });
  return [...boxes.values()].map(({ min, max }) => [min.x, min.y, max.x, max.y].map((value) => value * VINE_CELLS.sheet));
}

test('vines stand along their terrace, and a vine without neighbours keeps its own way', () => {
  const row = [0, 1, 2, 3].map((i) => ({ x: i * 1.2, y: 5, z: i * 0.4, yaw: 1, seed: i * 0.23 })), along = Math.atan2(-0.4, 1.2);
  rowYaws(row).forEach((yaw, i) => assert.ok(Math.abs(yaw - along - ((row[i]?.seed ?? 0) > 0.5 ? Math.PI : 0)) <= VINE_ROW.stray / 2 + NEAR, `${i}: ${yaw}`));
  assert.deepEqual(rowYaws([{ x: 0, y: 0, z: 0, yaw: 2.5, seed: 0.4 }]), [2.5]);
  assert.deepEqual(rowYaws([{ x: 0, y: 0, z: 0, yaw: 2.5, seed: 0.4 }, { x: 1, y: 3, z: 0, yaw: 0.5, seed: 0.4 }]), [2.5, 0.5]);
});

test('every corner of a leaf carries the middle of its own card, so a leaf moves as one piece', () => {
  for (const { geometry } of leaves) {
    const cards = geometry.getAttribute('aCard'), positions = geometry.getAttribute('position'), index = geometry.getIndex();
    assert.ok(index && cards.count === positions.count);
    cardRoots(positions.count, index).forEach((root, i) => {
      assert.equal(cards.getX(i), cards.getX(root));
      assert.ok(cards.getW(i) === cards.getW(root) && cards.getW(i) >= 0 && cards.getW(i) < 1);
    });
  }
});

test('far vines wear the leaves and shoots of near vines, only bigger on the screen than the old clump', () => {
  const near = leaves.filter(({ level }) => level === 'near').flatMap(({ geometry }) => rectsOf(geometry)), known = (rect: readonly number[]): boolean => near.some((one) => one.every((value, i) => Math.abs(value - (rect[i] ?? 0)) < 2));
  for (const cell of [...VINE_CELLS.shoots, ...VINE_CELLS.leaves]) assert.ok(known(cell), cell.join());
  for (const { level, geometry } of leaves.filter(({ level: one }) => one === 'far' || one === 'speck')) for (const rect of rectsOf(geometry)) assert.ok(known(rect), `${level} ${rect.join()}`);
  assert.equal(cellOf('near', 0), null);
  assert.equal(cellOf('speck', 4)?.size, 1);
});

test('what makes one stretch of a row differ from the next comes from its place, and its shadow runs the same lines', () => {
  const text = VINE_LEAVES.body('leaf', true);
  assert.equal(text, VINE_LEAVES.body('leaf', false));
  assert.doesNotMatch(text, /uTime|gl_InstanceID|gl_VertexID|cameraPosition|uWatch/);
  assert.ok(text.includes('instanceMatrix[3].xyz'));
  assert.equal(VINE_LEAVES.body('wood', true), VINE_LEAVES.body('wood', true));
});

test('the shader text holds no whole numbers, which a browser refuses beside a decimal', () => {
  for (const text of [VINE_LEAVES.body('leaf', true), VINE_LEAVES.tone, VINE_LEAVES.lit]) assert.deepEqual(text.match(WHOLE_NUMBER), null, text);
});

test('neighbours in a row grow into each other, rows stay apart, and gaps are wider than a pixel', () => {
  const { half, foot, tall, vigour, shoot, clump, lump, gap, wide } = VINE_ROW, spacing = 1.2, rise = 1.16;
  assert.ok(half * 2 > spacing * 1.2 && half < spacing);
  assert.ok(foot + tall[1] * vigour[1] < rise * 1.2 && shoot.metres[1] < 0.5);
  assert.ok(clump.metres > pixelAt(FLORA.species.vine.reach[3]) && lump.metres > clump.metres && gap.from[1] < gap.from[0]);
  assert.ok(wide > 1);
});

test('a vine leaf is yellow green in shade and in light, never white', () => {
  const PICTURE = [0.148, 0.203, 0.032] as const, { tone, dry } = VINE_ROW, { keep } = COAT.species.vine, { luma } = COAT, grey = (leaf: readonly number[]): number => leaf.reduce((sum, part, i) => sum + part * (luma[i] ?? 0), 0);
  for (const grown of [tone.dark, tone.light]) for (const dried of [0, dry.most]) {
    const leaf = PICTURE.map((part, i) => part * (FLORA.species.vine.tint[i] ?? 1) * (grown[i] ?? 1)), turned = leaf.map((part, i) => part + (grey(leaf) * (WILD.vine.dry.colour[i] ?? 1) - part) * dried);
    const [red = 0, green = 0, blue = 0] = turned.map((part) => grey(turned) * (1 - keep) + part * keep);
    assert.ok(red > green * 0.85 && red < green * 1.04 && blue < green * 0.65, [red, green, blue].map((part) => part.toFixed(3)).join());
  }
});
