import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshoptSimplifier } from 'meshoptimizer';
import type { GlbPart } from './kit.ts';
import { lighter, openEdges, smoothed } from './rock-levels.ts';

function lump(columns: number, rows: number): GlbPart {
  const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const turn = i % columns / columns * Math.PI * 2, rise = (0.1 + j / rows * 0.8) * Math.PI, way = [Math.sin(rise) * Math.cos(turn), Math.cos(rise), Math.sin(rise) * Math.sin(turn)], reach = 3 + 0.3 * Math.sin(turn * 5) * Math.sin(rise * 4);
    position.push(...way.map((value) => value * reach));
    normal.push(...way);
    uv.push(i / columns, j / rows);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const at = j * (columns + 1) + i;
    index.push(at, at + 1, at + columns + 2, at, at + columns + 2, at + columns + 1);
  }
  return { name: 'lump', material: 'stone', index: Uint32Array.from(index), position: Float32Array.from(position), normal: Float32Array.from(normal), uv: Float32Array.from(uv), colour: null };
}

test('a lighter version stays closed along the seam of its picture', async () => {
  await MeshoptSimplifier.ready;
  const stone = lump(96, 48), light = lighter(stone, 600), rims = 2 * 96;
  assert.equal(openEdges(stone), rims);
  assert.ok(light.index.length / 3 <= 600 && light.index.length / 3 > 300);
  assert.ok(openEdges(light) < rims / 2, String(openEdges(light)));
  assert.equal(light.position.length / 3, light.uv.length / 2);
});

test('normals are smooth across the seam and point outward', () => {
  const stone = lump(48, 24), way = smoothed(stone), row = 12 * 49;
  for (let k = 0; k < 3; k++) assert.ok(Math.abs((way[row * 3 + k] ?? 0) - (way[(row + 48) * 3 + k] ?? 0)) < 1e-6);
  const out = [0, 1, 2].reduce((sum, k) => sum + (way[row * 3 + k] ?? 0) * (stone.normal[row * 3 + k] ?? 0), 0);
  assert.ok(Math.abs(out) > 0.8, String(out));
});
