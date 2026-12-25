import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HOUSE_ROW, type Dress } from './dress.ts';
import { gridAround, packTops, raise, roofsAround, shadeTops, TOWN_SHADE, TOWN_SHADE_GLSL, townShade, type ShadeGrid } from './town-shade.ts';

const grid: ShadeGrid = { wide: 80, deep: 80, metres: 1, x: 0, z: 0 }, LOW_SUN = [0.6, 0.5, 0.8] as const;

function tower(high: number): Float32Array {
  const heights = new Float32Array(grid.wide * grid.deep).fill(-Infinity), corner = (x: number, z: number): readonly [number, number, number] => [x, high, z];
  raise(heights, grid, [corner(40, 40), corner(48, 40), corner(48, 48)]);
  raise(heights, grid, [corner(40, 40), corner(48, 48), corner(40, 48)]);
  return heights;
}

test('a roof fills the ground it covers and nothing else', () => {
  const heights = tower(20), covered = heights.filter((height) => height === 20).length;
  assert.ok(covered >= 60 && covered <= 68, `${covered} square metres`);
  assert.equal(heights[0], -Infinity);
});

test('a tower throws its shade away from the sun, and the shade sinks with the distance', () => {
  const tops = shadeTops(tower(20), grid, LOW_SUN), at = (metres: number): number => tops[Math.round(44 - LOW_SUN[2] * metres) * grid.wide + Math.round(44 - LOW_SUN[0] * metres)] ?? -Infinity;
  assert.ok(at(10) > at(20) && at(20) > at(30), `${at(10)} ${at(20)} ${at(30)}`);
  assert.ok(Math.abs(at(20) - at(30) - 5) < 0.8, 'half a metre of height for each metre of way');
  assert.equal(tops[70 * grid.wide + 70], -Infinity, 'the sunny side stays clear');
});

test('the shade is the same whichever way the sun leans', () => {
  for (const sun of [[0.6, 0.5, 0.8], [-0.6, 0.5, 0.8], [0.8, 0.5, -0.6], [-0.8, 0.5, -0.6]] as const) {
    const tops = shadeTops(tower(20), grid, sun), top = tops[Math.round(44 - sun[2] * 20) * grid.wide + Math.round(44 - sun[0] * 20)] ?? -Infinity;
    assert.ok(top > 10 && top < 16, `${sun.join()} gives ${top}`);
  }
});

test('a wall knows how many roofs stand around it and how high they are', () => {
  const { top, share } = roofsAround(tower(20), grid), at = (x: number, z: number): readonly [number, number] => [top[z * grid.wide + x] ?? 0, share[z * grid.wide + x] ?? 0], [high, beside] = at(38, 44), [, amid] = at(44, 44);
  assert.ok(Math.abs(high - 20) < 0.01 && beside > 0.15 && amid > beside * 1.5 && amid <= 1);
  assert.deepEqual(at(10, 10), [TOWN_SHADE.low, 0]);
  assert.ok(Math.abs(at(37, 44)[1] - beside) < 0.12, 'it changes slowly from metre to metre');
});

test('heights survive the packing to within a step a pixel cannot show', () => {
  const step = TOWN_SHADE.tall / TOWN_SHADE.levels, packed = packTops(new Float32Array([31.4, -Infinity]), new Float32Array([90, 500]), { top: new Float32Array([20, TOWN_SHADE.low]), share: new Float32Array([0.4, 0]) });
  assert.ok(Math.abs((packed[0] ?? 0) * step + TOWN_SHADE.low - 31.4) <= step / 2);
  assert.deepEqual([packed.length, packed[4], packed[5], packed[6], packed[7]], [8, 0, TOWN_SHADE.levels, 0, 0]);
  assert.ok(Math.abs((packed[2] ?? 0) * step + TOWN_SHADE.low - 20) <= step / 2 && Math.abs((packed[3] ?? 0) / TOWN_SHADE.levels - 0.4) < 0.003);
  assert.ok(step < TOWN_SHADE.soft);
});

test('the sheet covers every house', () => {
  const wide = Object.keys(HOUSE_ROW).length, houses = new Float32Array(wide * 2), shape = new THREE.BoxGeometry(8, 12, 8);
  houses.set([30], wide + HOUSE_ROW.x);
  houses.set([50], wide + HOUSE_ROW.z);
  const none = new Float32Array(), dress: Dress = { houses, rocks: none, plants: none, poles: none, note: { houses: ['house-00'], rocks: [], plants: [], paints: [], poles: [] } }, { tTownShade, uTownShade } = townShade(dress, [shape]), { x, y, z, w } = uTownShade.value;
  for (const [atX, atZ] of [[0, 0], [30, 50]] as const) {
    const u = (atX - x) * z, v = (atZ - y) * w;
    assert.ok(u > 0 && u < 1 && v > 0 && v < 1);
  }
  assert.equal(tTownShade.value.format, THREE.RGBAFormat);
  assert.deepEqual(gridAround([]), { wide: 1, deep: 1, metres: TOWN_SHADE.metres, x: 0, z: 0 });
});

test('its shader writes every number as a decimal and leaves the night alone', () => {
  assert.deepEqual(TOWN_SHADE_GLSL.lit.match(/(?<![\w.])\d+(?![\w.])/g), null);
  assert.equal(TOWN_SHADE_GLSL.lit.split('(1.0 - uTurn)').length - 1, 2);
});
