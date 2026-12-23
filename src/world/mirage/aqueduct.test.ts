import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST, roadLift, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { AQUEDUCT, coreSheet, ownBeds, ruinPlace, ruinPlants, type RuinNote } from './aqueduct.ts';
import { DRESS, PLANT_ROW, type Dress, type DressNote } from './dress.ts';
import type { FloraAssets, SpeciesName } from './flora.ts';
import type { Kit, KitNote } from './kit.ts';
import { openPack, type Pack } from './pack.ts';

const CAR_SPACE = 4.5;

await MeshoptDecoder.ready;
function open<Note>(path: string): Pack<Note> {
  const file = readFileSync(`public/${path}`);
  return openPack<Note>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder);
}

const track = buildTrack(MIRAGE_COAST), place = ruinPlace(track), stones = open<KitNote>(`${AQUEDUCT.folder}/aqueduct.bin`), note = JSON.parse(readFileSync(`public/${AQUEDUCT.folder}/aqueduct.json`, 'utf8')) as RuinNote;
const corners = stones.note.pieces.flatMap(({ name, low, high }, i) => {
  const packed = stones.part(`${i}p`), at = (corner: number, axis: number): number => (low[axis] ?? 0) + ((high[axis] ?? 0) - (low[axis] ?? 0)) * (packed[corner * 4 + axis] ?? 0) / 65535;
  return Array.from({ length: packed.length / 4 }, (_, corner) => ({ name, x: at(corner, 0), y: at(corner, 1) }));
});

test('the piers stand outside the walls the car slides along, and no stone hangs into the arch', () => {
  const { wide, tall, low, over } = AQUEDUCT.clear;
  assert.ok(wide > WIDTH.wall + 0.4 && over * 2 >= 17 && tall >= 8);
  assert.deepEqual([...new Set(corners.map(({ name }) => name))].sort(), ['far', 'near', 'rubble']);
  for (const { name, x, y } of corners) {
    const side = Math.abs(x), where = `${name} at ${x.toFixed(2)}, ${y.toFixed(2)}`;
    if (y > low && y < CAR_SPACE) assert.ok(side > wide, where);
    if (y >= CAR_SPACE && y < tall) assert.ok(side > WIDTH.wall, where);
    if (y > low && side < over) assert.ok(y > tall, where);
  }
});

test('the ruin crosses the road at a right angle, level with the tarmac', () => {
  const road = frameAlong(track, AQUEDUCT.station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), middle = new THREE.Vector3().applyMatrix4(place), bay = new THREE.Vector3(20, 0, 0).applyMatrix4(place).sub(middle), back = new THREE.Vector3(0, 0, 6).applyMatrix4(place).sub(middle);
  assert.ok(Math.hypot(middle.x - road.x, middle.z - road.z) < 1e-6 && Math.abs(middle.y - roadLift(AQUEDUCT.station)) < 1e-6);
  assert.ok(Math.abs(bay.x * road.nx + bay.z * road.nz + 20) < 1e-6);
  assert.ok(Math.abs(back.x * road.tx + back.z * road.tz + 6) < 1e-6);
});

test('a dark sheet stands behind the stones and never sticks out of them', () => {
  const core = coreSheet(note.core), at = core.getAttribute('position'), index = core.getIndex(), front = new Map<string, number>(), cell = (x: number, y: number): string => `${Math.round(x)},${Math.round(y)}`;
  assert.ok(index && note.core.length > 400 && note.core.length < 1000 && at.count === note.core.length * 4 && index.count === note.core.length * 6);
  stones.note.pieces.forEach(({ name, low, high }, i) => {
    if (name !== 'near') return;
    const packed = stones.part(`${i}p`), along = (corner: number, axis: number): number => (low[axis] ?? 0) + ((high[axis] ?? 0) - (low[axis] ?? 0)) * (packed[corner * 4 + axis] ?? 0) / 65535;
    for (let corner = 0; corner < packed.length / 4; corner++) front.set(cell(along(corner, 0), along(corner, 1)), Math.max(front.get(cell(along(corner, 0), along(corner, 1))) ?? 0, along(corner, 2)));
  });
  const { wide, tall, low, over } = AQUEDUCT.clear;
  for (let corner = 0; corner < at.count; corner++) {
    const x = at.getX(corner), y = at.getY(corner), z = at.getZ(corner), side = Math.abs(x), where = `${x}, ${y}, ${z}`;
    assert.ok(z > 0.7 && z < 1.7, where);
    assert.ok(y < low || (side > wide || y > CAR_SPACE && side > WIDTH.wall || y > tall && (side > over || y > tall + 1)), where);
    const stone = front.get(cell(x, y));
    assert.ok(stone === undefined || stone > z, `${where} in front of ${stone}`);
  }
});

test('only real plants grow on the stones, and none over the road', () => {
  const names = new Set(open<DressNote>(DRESS.file).note.plants), { wide, tall } = AQUEDUCT.clear;
  assert.ok(note.plants.length > 200, String(note.plants.length));
  for (const [x, y, z, name, scale] of note.plants) {
    assert.ok(names.has(name), name);
    assert.ok([x, y, z].every(Number.isFinite) && scale > 0 && scale < 2, `${name} ${scale}`);
    assert.ok(y > tall || Math.abs(x) > wide, `${name} at ${x.toFixed(1)}, ${y.toFixed(1)}`);
  }
});

test('the plants of the ruin get their own rows', () => {
  const empty = new Float32Array(0), dress: Dress = { note: { rocks: [], plants: [], houses: [], paints: [], poles: [] }, rocks: empty, plants: empty, houses: empty, poles: empty }, made = ruinPlants(note.plants, place, dress), wide = Object.keys(PLANT_ROW).length;
  assert.equal(made.plants.length, note.plants.length * wide);
  assert.ok(made.plants.every(Number.isFinite));
  note.plants.forEach(([, , , name], row) => assert.equal(made.note.plants[made.plants[row * wide + PLANT_ROW.piece] ?? -1], name));
});

test('the beds of the ruin share the leaves of the coast but not its counts', () => {
  const geometry = new THREE.BoxGeometry(), kit: Kit = new Map([['grass-a', [{ material: 'grass', geometry }]]]), assets: FloraAssets = { sheets: new Map(), kits: new Map<SpeciesName, Kit>([['grass', kit]]) }, twin = ownBeds(assets).kits.get('grass')?.get('grass-a')?.[0]?.geometry;
  assert.ok(twin && twin !== geometry);
  assert.ok(twin.getAttribute('position') === geometry.getAttribute('position') && twin.getIndex() === geometry.getIndex());
});
