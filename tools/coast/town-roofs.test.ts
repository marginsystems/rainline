import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { KitNote } from '../../src/world/mirage/kit.ts';
import { openPack } from '../../src/world/mirage/pack.ts';
import { LIFT, raiseRoof, raiseRoofs, ROOFED, TOWN_ROOFS } from './town-roofs.ts';

await MeshoptDecoder.ready;

type Three = readonly [number, number, number];

const WAS = Math.tan(TOWN_ROOFS.was * Math.PI / 180), OVER = 0.42, UP: Three = [0, 1, 0], TOP = 12.4, HALF = 3.9;
const moved = (name: string, place: Three, normal: Three = UP): Three => raiseRoof(name, { place, normal }).place;

test('walls, floors and flat roofs stay as they are', () => {
  for (const place of [[6.5, 0, 3.9], [6.5, 11.5, -3.9], [0, -7, 0], [2, 9.3, 3.9]] as const) assert.deepEqual(moved('house-05', place), place);
  for (const name of ['house-06', 'house-09', 'house-11', 'house-13', 'house-15']) assert.deepEqual(moved(name, [1, 14, 2]), [1, 14, 2]);
});

test('a ridge rises to the new pitch, the top of the wall stays and what stands on the slope rises with it', () => {
  const ridge = moved('house-05', [0, TOP + HALF * WAS, 0]), foot = moved('house-05', [0, TOP, HALF]), half = moved('house-05', [0, TOP + HALF / 2 * WAS, HALF / 2]), chimney = moved('house-05', [1, TOP + HALF * WAS + 1, 0]);
  assert.ok(Math.abs(ridge[1] - TOP - HALF * (WAS + LIFT)) < 1e-6 && Math.abs(foot[1] - TOP) < 1e-6 && Math.abs(half[1] - TOP - HALF / 2 * (WAS + LIFT)) < 1e-6);
  assert.ok(Math.abs(chimney[1] - ridge[1] - 1) < 1e-6);
});

test('the eave reaches further out and stays in the line of the steeper slope', () => {
  const [, y, z] = moved('house-05', [0, TOP - OVER * WAS, HALF + OVER]);
  assert.ok(Math.abs(z - HALF - OVER * TOWN_ROOFS.wider) < 1e-6 && z - HALF > 0.7 && z - HALF < 1);
  assert.ok(Math.abs(TOP - y - (z - HALF) * (WAS + LIFT)) < 1e-6);
  const corner = moved('house-10', [4.1 + OVER, TOP - OVER * WAS, 4.3 + OVER]);
  assert.ok(Math.abs(corner[0] - 4.1 - OVER * TOWN_ROOFS.wider) < 1e-6 && Math.abs(corner[2] - 4.3 - OVER * TOWN_ROOFS.wider) < 1e-6);
});

test('the light meets the steeper roof at its true angle', () => {
  const long = Math.hypot(WAS, 1), [x, y, z] = raiseRoof('house-05', { place: [0, TOP + 0.6, 1.8], normal: [0, 1 / long, WAS / long] }).normal;
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9 && Math.abs(z / y - WAS - LIFT) < 1e-6 && Math.abs(x) < 1e-9);
  assert.deepEqual(raiseRoof('house-05', { place: [6.5, TOP + 0.4, 1], normal: [1, 0, 0] }).normal, [1, 0, 0]);
});

test('both levels of a house take the same roof and keep their corners and colours', () => {
  const part = { name: 'house-05-far', material: 'far', index: Uint32Array.from([0, 1, 2]), position: Float32Array.from([0, TOP + HALF * WAS, 0, 1, 0, 0, 0, 3, 0]), normal: Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0]), uv: new Float32Array(6), colour: null }, far = raiseRoofs(part), near = raiseRoofs({ ...part, name: 'house-05-near' });
  assert.deepEqual(far.position, near.position);
  assert.ok((far.position[1] ?? 0) > (part.position[1] ?? 0) + 0.5 && far.index === part.index && far.uv === part.uv);
});

test('the houses of the game wear the steeper roofs', () => {
  const file = readFileSync('public/mirage/houses/houses.bin'), { pieces } = openPack<KitNote>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder).note;
  for (const name of Object.keys(ROOFED)) assert.ok(pieces.filter((piece) => piece.name.startsWith(`${name}-`)).length > 0, name);
  for (const { name, high: [, top = 0, front = 0], low: [, , back = 0] } of pieces) if (name.startsWith('house-05')) assert.ok(top > TOP + HALF * (WAS + LIFT) - 0.05 && front > HALF + 0.7 && back < -HALF - 0.7, name);
});
