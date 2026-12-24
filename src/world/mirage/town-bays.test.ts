import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAY_GLSL, bayCells, baysOf, baySheet, sideOf, topCells, topsOf, TOWN_BAYS } from './town-bays.ts';

interface Plate {
  readonly low: number;
  readonly high: number;
  readonly foot: number;
  readonly top: number;
  readonly glass: boolean;
}

const SHUTTER = [0.3, 0.87] as const, WALL = [0.3, 0.2] as const;

function house(plates: readonly Plate[], uvs: readonly (readonly [number, number])[]): THREE.BufferGeometry {
  const made = new THREE.BufferGeometry(), index = plates.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner));
  made.setAttribute('position', new THREE.Float32BufferAttribute(plates.flatMap(({ low, high, foot, top }) => [low, foot, 4, high, foot, 4, high, top, 4, low, top, 4]), 3));
  made.setAttribute('normal', new THREE.Float32BufferAttribute(plates.flatMap(() => [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  made.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flatMap((uv) => [...uv, ...uv, ...uv, ...uv]), 2));
  made.setAttribute('color', new THREE.Float32BufferAttribute(plates.flatMap(({ glass }) => Array.from({ length: 4 }, () => [0, 1, glass ? 1 : 0, 1]).flat()), 4));
  made.setIndex(index);
  return made;
}

const pane: Plate = { low: -1, high: -0.1, foot: 4.1, top: 5.56, glass: true };
const leaves: Plate[] = [{ low: 1, high: 1.46, foot: 4.1, top: 5.5, glass: false }, { low: 1.47, high: 1.93, foot: 4.1, top: 5.5, glass: false }];
const ajar: Plate = { low: 3.3, high: 3.7, foot: 4.1, top: 5.5, glass: false };
const front = house([pane, ...leaves, ajar], [WALL, SHUTTER, SHUTTER, SHUTTER]);

test('windows and closed shutters of a house are found where they stand', () => {
  const [open, shut, ...more] = baysOf(front);
  assert.equal(more.length, 0);
  assert.ok(open && !open.shut && open.side === 0 && open.storey === 1);
  assert.ok(Math.abs(open.low + 1) < 1e-6 && Math.abs(open.high + 0.1) < 1e-6);
  assert.ok(Math.abs(open.sill - 1) < 1e-6 && Math.abs(open.head - 2.46) < 1e-6);
  assert.ok(shut?.shut && Math.abs(shut.low - 1) < 1e-6 && Math.abs(shut.high - 1.93) < 1e-6);
});

test('a window with an open shutter beside it is known, a bare one is not, and the sheet keeps both apart', () => {
  const { bins, half } = TOWN_BAYS, hung = house([pane, { low: 0, high: 0.45, foot: 4.1, top: 5.5, glass: false }, { ...pane, low: 4, high: 4.9 }], [WALL, SHUTTER, WALL]), [first, second, ...more] = baysOf(hung), cells = bayCells([baysOf(hung)]);
  assert.ok(first?.leaved && second && !second.leaved && more.length === 0);
  const ledge = (u: number): number => cells[(bins + Math.floor((u + half) / half / 2 * bins)) * 4 + 2] ?? 0;
  assert.ok(ledge(-0.5) % 2 === 1 && ledge(4.4) % 2 === 0 && ledge(-0.5) - 1 === ledge(4.4));
});

test('every spot of a wall knows its nearest window', () => {
  const { bins, half, storeys, sides, widest, storey } = TOWN_BAYS, cells = bayCells([[], baysOf(front)]), at = (u: number, floor: number): number[] => [...cells.slice(((sides * storeys + floor) * bins + Math.floor((u + half) / half / 2 * bins)) * 4).slice(0, 4)];
  const [middle = 0, wide = 0, sill = 0, head = 0] = at(-1.6, 1), [, shut = 0] = at(1.7, 1);
  assert.ok(Math.abs(middle / 255 * half * 2 - half + 0.55) < 0.05);
  assert.ok(Math.abs(wide / 127 * widest - 0.45) < 0.02);
  assert.ok(Math.abs(sill / 255 * storey - 1) < 0.02 && Math.abs(head / 255 * storey - 2.46) < 0.02);
  assert.ok(shut > 128);
  assert.deepEqual(at(0, 3), [0, 0, 0, 0]);
});

test('the sheet has one row for every storey of every wall and one for its upper edge', () => {
  const { bins, sides, storeys } = TOWN_BAYS, sheet = baySheet([front, undefined]);
  assert.equal(sheet.image.width, bins);
  assert.equal(sheet.image.height, 2 * sides * (storeys + 1));
  assert.ok(BAY_GLSL.includes(`textureSize(tTownBays, 0).y / ${storeys + 1} * ${storeys}`));
});

function walls(corners: readonly (readonly [x: number, y: number, z: number])[][]): THREE.BufferGeometry {
  const made = new THREE.BufferGeometry(), index: number[] = [];
  let first = 0;
  for (const wall of corners) {
    for (let i = 2; i < wall.length; i++) index.push(first, first + i - 1, first + i);
    first += wall.length;
  }
  made.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(2), 3));
  made.setAttribute('normal', new THREE.Float32BufferAttribute(corners.flat().flatMap(() => [0, 0, 1]), 3));
  made.setAttribute('color', new THREE.Float32BufferAttribute(corners.flat().flatMap(() => [1, 1, 0, 1]), 4));
  made.setIndex(index);
  return made;
}

const gabled = walls([[[-4, -7, 4], [4, -7, 4], [4, 12, 4], [0, 15, 4], [-4, 12, 4]], [[-4, 0, 1], [2, 0, 1], [2, 20, 1], [-4, 20, 1]]]), binAt = (u: number): number => Math.floor((u + TOWN_BAYS.half) / TOWN_BAYS.half / 2 * TOWN_BAYS.bins);

test('the upper edge of a wall is known everywhere, also under a gable and on a wall further back', () => {
  const tops = topsOf(gabled), [middle, back] = tops[binAt(0.1)] ?? [], [side, none] = tops[binAt(3)] ?? [];
  assert.ok(middle && Math.abs(middle.top - 14.9) < 0.15 && middle.plane === 4 && middle.foot === -7);
  assert.ok(back && back.top === 20 && back.plane === 1);
  assert.ok(side && Math.abs(side.top - 12.8) < 0.2 && none === undefined);
  assert.deepEqual(tops[binAt(6)], []);
});

test('beside a wall the sheet repeats its last edge, so cornices and shutters that stick out find one', () => {
  const { bins, sides, half, walls: { tall } } = TOWN_BAYS, cells = topCells([[], topsOf(gabled)]), at = (u: number): number[] => [...cells.slice((sides * bins + binAt(u)) * 4).slice(0, 4)], [top = 0, plane = 0, upper = 0, behind = 0] = at(-1);
  assert.ok(Math.abs(top / 255 * tall - 14.25) < 0.2 && Math.abs(plane / 255 * half * 2 - half - 4) < 0.05);
  assert.ok(Math.abs(upper / 255 * tall - 20) < 0.1 && Math.abs(behind / 255 * half * 2 - half - 1) < 0.05);
  assert.deepEqual(at(8), at(3.9));
  assert.deepEqual([...cells.slice(0, 4)], [0, 0, 0, 0]);
});

test('a wall is named by the way it looks', () => {
  assert.deepEqual([sideOf(0, 1), sideOf(0, -1), sideOf(1, 0), sideOf(-1, 0)], [0, 1, 2, 3]);
});
