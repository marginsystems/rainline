import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { openModel } from './parcels.ts';
import { CALM, calmed, calmModel, paintOf, type Skin } from './paint-surface.ts';

const SHEET = { size: 0.6, cells: 40, wave: 0.0009, waves: 7, fold: 40 } as const;
const SHIPPED = { every: 97, ripple: 1.1 } as const;

function sheet(height: (x: number, z: number) => number): Skin {
  const plane = new THREE.PlaneGeometry(SHEET.size, SHEET.size, SHEET.cells, SHEET.cells).rotateX(-Math.PI / 2), place = plane.getAttribute('position');
  for (let i = 0; i < place.count; i++) place.setY(i, height(place.getX(i), place.getZ(i)));
  plane.computeVertexNormals();
  return { points: place.array, normals: Float32Array.from(plane.getAttribute('normal').array), index: plane.index?.array ?? [] };
}

const inside = ({ points }: Skin, at: number): boolean => Math.max(Math.abs(points[at * 3] ?? 0), Math.abs(points[at * 3 + 2] ?? 0)) < SHEET.size / 2 - CALM.reach;

const lean = (normals: ArrayLike<number>, at: number, x: number, y: number): number => new THREE.Vector3().fromArray(normals, at * 3).angleTo(new THREE.Vector3(x, y, 0)) * THREE.MathUtils.RAD2DEG;

test('small ripples in a flat panel are taken out', () => {
  const skin = sheet((x) => SHEET.wave * Math.sin(x / SHEET.size * 2 * Math.PI * SHEET.waves)), [normals = skin.normals] = calmed([skin]).normals;
  const worst = (rows: ArrayLike<number>): number => Math.max(...Array.from({ length: rows.length / 3 }, (_, at) => (inside(skin, at) ? lean(rows, at, 0, 1) : 0)));
  assert.ok(worst(skin.normals) > 3, `${worst(skin.normals)}`);
  assert.ok(worst(normals) < worst(skin.normals) / 4, `${worst(normals)}`);
});

test('a round panel keeps its curve', () => {
  const round = 1.2, skin = sheet((x) => Math.sqrt(round ** 2 - x ** 2) - round), [normals = skin.normals] = calmed([skin]).normals;
  for (let at = 0; at < normals.length / 3; at++) if (inside(skin, at)) assert.ok(lean(normals, at, (skin.points[at * 3] ?? 0) / round, Math.sqrt(1 - ((skin.points[at * 3] ?? 0) / round) ** 2)) < 0.5, `${at}`);
});

test('a crease stays as sharp as it was', () => {
  const slope = Math.tan(SHEET.fold / 2 * THREE.MathUtils.DEG2RAD), skin = sheet((x) => -Math.abs(x) * slope), [normals = skin.normals] = calmed([skin]).normals;
  const side = Math.sin(SHEET.fold / 2 * THREE.MathUtils.DEG2RAD), up = Math.cos(SHEET.fold / 2 * THREE.MathUtils.DEG2RAD), step = SHEET.size / SHEET.cells;
  for (let at = 0; at < normals.length / 3; at++) {
    const x = skin.points[at * 3] ?? 0;
    if (inside(skin, at) && Math.abs(x) > step / 2) assert.ok(lean(normals, at, Math.sign(x) * side, up) < 1.5, `${x}: ${lean(normals, at, Math.sign(x) * side, up)}`);
  }
});

test('the car is shipped with calm paint, and the tool changes nothing but surface directions', () => {
  const file = readFileSync('public/models/strada.glb'), parts = paintOf(openModel(file));
  assert.ok(parts.length > 3);
  const { turned } = calmed(parts, SHIPPED.every);
  assert.ok(turned < SHIPPED.ripple, `${turned}`);
  for (const { normals } of parts) for (let at = 0; at < normals.length / 3; at += SHIPPED.every) assert.ok(Math.abs(new THREE.Vector3().fromArray(normals, at * 3).length() - 1) < 0.001);
});

test('a file keeps its size and its other bytes', () => {
  const box = new THREE.BoxGeometry(0.02, 0.02, 0.02), rows = [box.getAttribute('position').array, box.getAttribute('normal').array].map((array) => Buffer.from(Float32Array.from(array).buffer)), corners = Buffer.from(Uint16Array.from(box.index?.array ?? []).buffer), body = Buffer.concat([...rows, corners]);
  const [places = 0, ways = 0] = rows.map((row) => row.length), head = Buffer.from(JSON.stringify({
    materials: [{ name: 'Paint' }], buffers: [{ byteLength: body.length }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: places }, { buffer: 0, byteOffset: places, byteLength: ways }, { buffer: 0, byteOffset: places + ways, byteLength: corners.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 24, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' }, { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' }],
  })), text = Buffer.concat([head, Buffer.alloc((4 - head.length % 4) % 4, ' ')]), words = Buffer.alloc(20), more = Buffer.alloc(8);
  [0x46546c67, 2, 28 + text.length + body.length, text.length, 0x4e4f534a].forEach((value, i) => words.writeUInt32LE(value, i * 4));
  more.writeUInt32LE(body.length, 0);
  more.writeUInt32LE(0x004e4942, 4);
  const before = Buffer.concat([words, text, more, body]), after = calmModel(before).file, from = before.length - ways - corners.length;
  assert.equal(after.length, before.length);
  assert.deepEqual(Buffer.from(after.subarray(0, from)), before.subarray(0, from));
  assert.deepEqual(Buffer.from(after.subarray(from + ways)), before.subarray(from + ways));
});
