import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST, roadLift, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { AQUEDUCT, coreSheet, mayArrive, ownBeds, ruinPlace, ruinPlants, type RuinNote } from './aqueduct.ts';
import { RUIN_WEAR, wear } from './aqueduct-wear.ts';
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
const worn: ReadonlyMap<string, number> = new Map(RUIN_WEAR.pieces), corners = stones.note.pieces.flatMap(({ name, low, high }, i) => {
  const packed = stones.part(`${i}p`), places = Float32Array.from({ length: packed.length / 4 * 3 }, (_, k) => { const axis = k % 3; return (low[axis] ?? 0) + ((high[axis] ?? 0) - (low[axis] ?? 0)) * (packed[Math.floor(k / 3) * 4 + axis] ?? 0) / 65535; });
  const crumbling = worn.get(name);
  if (crumbling !== undefined) wear(places, crumbling);
  return Array.from({ length: places.length / 3 }, (_, corner) => ({ name, x: places[corner * 3] ?? 0, y: places[corner * 3 + 1] ?? 0, z: places[corner * 3 + 2] ?? 0 }));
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

test('the ruin joins the road only where it lies behind the driver, never in view', () => {
  const spot = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, ruin = { ...frameAlong(track, AQUEDUCT.station, { ...spot }) }, wide = Math.cos(70 * Math.PI / 180);
  let metres = 0;
  for (let station = 0; station < track.length; station += 5) {
    if (!mayArrive(station)) continue;
    metres += 5;
    const car = frameAlong(track, station, { ...spot }), x = ruin.x - car.x, z = ruin.z - car.z;
    assert.ok((x * car.tx + z * car.tz) / Math.hypot(x, z) < wide, `in view from ${station}`);
  }
  assert.ok(metres > 1000, String(metres));
  for (const station of [1200, 1500, 1900, 2100, 2200]) assert.ok(!mayArrive(station), String(station));
});

test('the ruin fades in within a second even while the clock stands still', () => {
  assert.ok(AQUEDUCT.fadeFrames >= 30 && AQUEDUCT.fadeFrames <= 60 * AQUEDUCT.fadeSeconds);
});

test('the ruin crosses the road at a right angle, level with the tarmac', () => {
  const road = frameAlong(track, AQUEDUCT.station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), middle = new THREE.Vector3().applyMatrix4(place), bay = new THREE.Vector3(20, 0, 0).applyMatrix4(place).sub(middle), back = new THREE.Vector3(0, 0, 6).applyMatrix4(place).sub(middle);
  assert.ok(Math.hypot(middle.x - road.x, middle.z - road.z) < 1e-6 && Math.abs(middle.y - roadLift(AQUEDUCT.station)) < 1e-6);
  assert.ok(Math.abs(bay.x * road.nx + bay.z * road.nz + 20) < 1e-6);
  assert.ok(Math.abs(back.x * road.tx + back.z * road.tz + 6) < 1e-6);
});

test('a sheet of rubble stands behind the stones and never sticks out of them', () => {
  const core = coreSheet(note.core), at = core.getAttribute('position'), index = core.getIndex(), front = new Map<string, number>(), cell = (x: number, y: number): string => `${Math.round(x)},${Math.round(y)}`;
  assert.ok(index && note.core.length > 400 && note.core.length < 1000 && at.count === note.core.length * 4 && index.count === note.core.length * 6);
  for (const { name, x, y, z } of corners) if (name === 'near') front.set(cell(x, y), Math.max(front.get(cell(x, y)) ?? 0, z));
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
