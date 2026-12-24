import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { clearPlants, CLEARINGS } from './clearings.ts';
import { DRESS, HOUSE_ROW, PLANT_ROW, type Dress, type DressNote } from './dress.ts';
import { createMirageUniforms } from './finish.ts';
import { buildFlora, FLORA, type SpeciesName } from './flora.ts';
import { coarseLocator } from './ground-plan.ts';
import type { Kit, KitMesh, KitNote } from './kit.ts';
import type { LandNote } from './land.ts';
import { openPack, type Pack } from './pack.ts';
import { TOWN_PLANTS, townPlants, withTownPlants } from './town-plants.ts';

await MeshoptDecoder.ready;

const MOST_TRIANGLES = 150_000, CLEAR = { wall: 0.7, road: 16, ground: 0.06, sea: 0 } as const, DRIVE = { step: 10, behind: 7, high: 3 } as const, KINDS = ['cypress', 'umbrella', 'olive', 'scrub'] as const satisfies readonly SpeciesName[];

function open<Note>(path: string): Pack<Note> {
  const file = readFileSync(`public/${path}`);
  return openPack<Note>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder);
}

const track = buildTrack(MIRAGE_COAST), pack = open<DressNote>(DRESS.file), part = (name: string): Float32Array => new Float32Array(pack.part(name));
const dress: Dress = { note: pack.note, rocks: part('rocks'), plants: part('plants'), houses: part('houses'), poles: part('poles') }, plants = townPlants(track, dress.note.plants), places = TOWN_PLANTS.growths.flatMap(({ kind, spots }) => spots.map(([x, y, z, scale]) => ({ kind, x, y, z, scale })));

function kitOf(name: SpeciesName): Kit {
  const kit = open<KitNote>(`mirage/${FLORA.species[name].folder}/${name}.bin`), shapes = new Map<string, KitMesh[]>();
  kit.note.pieces.forEach(({ name: piece, material, low, high }, i) => {
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3().fromArray(low), new THREE.Vector3().fromArray(high)]).setIndex(new THREE.BufferAttribute(new Uint32Array(kit.part(`${i}i`)), 1));
    shapes.set(piece, [...(shapes.get(piece) ?? []), { material, geometry }]);
  });
  return shapes;
}

test('the green between the houses never sends more triangles than it was given, wherever the car is on the lap', () => {
  const shared = createMirageUniforms(), map = new THREE.Texture(), sheets = new Map(KINDS.flatMap((kind) => FLORA.species[kind].sheets.map((sheet) => [`${kind}-${sheet}`, { map, normalMap: map }] as const)));
  const flora = buildFlora({ kits: new Map(KINDS.map((kind): [SpeciesName, Kit] => [kind, kitOf(kind)])), sheets }, { ...dress, plants }, shared), camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 2000);
  camera.layers.enable(UNREFLECTED_LAYER);
  let most = 0;
  for (let station = 0; station < track.length; station += DRIVE.step) {
    const { x, z, tx, tz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
    camera.position.set(x - tx * DRIVE.behind, DRIVE.high, z - tz * DRIVE.behind);
    camera.lookAt(x + tx, DRIVE.high, z + tz);
    camera.updateMatrixWorld(true);
    flora.update({ x, z, yaw: Math.atan2(tx, tz), detail: 1 });
    let sent = 0;
    for (const mesh of flora.group.children) {
      assert.ok(mesh instanceof THREE.InstancedMesh);
      Reflect.apply(mesh.onBeforeRender, mesh, [null, null, camera]);
      sent += (mesh.visible ? mesh.count : 0) * (mesh.geometry.getIndex()?.count ?? 0) / 3;
      Reflect.apply(mesh.onAfterRender, mesh, []);
    }
    assert.ok(sent < MOST_TRIANGLES, `${sent} triangles at station ${station}`);
    most = Math.max(most, sent);
  }
  assert.ok(most > MOST_TRIANGLES / 3, `only ${most} triangles were counted`);
});

test('no plant stands inside a house, on the road or in a clearing, and no crown grows into a wall', () => {
  const locate = coarseLocator(track), { pieces } = open<KitNote>('mirage/houses/houses.bin').note, boxes = dress.note.houses.map((name) => pieces.filter((piece) => piece.name.startsWith(`${name}-`))), wide = Object.keys(HOUSE_ROW).length;
  const homes = Array.from({ length: dress.houses.length / wide }, (_, row) => dress.houses.subarray(row * wide, (row + 1) * wide)), beyond = (value: number, low = 0, high = 0): number => Math.max(low - value, 0, value - high);
  assert.ok(homes.length > 100 && boxes.every((box) => box.length > 0));
  for (const { kind, x, z, scale } of places) {
    const wall = Math.min(...homes.flatMap((home) => {
      const dx = x - (home[HOUSE_ROW.x] ?? 0), dz = z - (home[HOUSE_ROW.z] ?? 0), yaw = home[HOUSE_ROW.yaw] ?? 0, across = dx * Math.cos(yaw) - dz * Math.sin(yaw), along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      return (boxes[home[HOUSE_ROW.piece] ?? 0] ?? []).map(({ low, high }) => Math.hypot(beyond(across, low[0], high[0]), beyond(along, low[2], high[2])));
    })), crown = Object.entries(CLEARINGS.crowns).find(([name]) => name === kind)?.[1] ?? 0, { station, lateral } = locate(x, z);
    assert.ok(wall > Math.max(CLEAR.wall, crown * scale), `${kind} ${wall.toFixed(2)} m from a wall at ${station.toFixed(0)}`);
    assert.ok(lateral > CLEAR.road, `${kind} ${lateral.toFixed(1)} m beside the road at ${station.toFixed(0)}`);
  }
  const own = { ...dress, plants };
  assert.equal(clearPlants(track, own), own);
});

test('every plant stands on the land', () => {
  const land = open<LandNote>('mirage/coast/land.bin'), { half, cells, low, high } = land.note, corners = land.part('vertices'), metres = half * 2 / cells, key = (x: number, z: number): number => Math.round(x * 10) * 1e5 + Math.round(z * 10);
  const levels = new Map(places.map(({ x, z }): [number, number[]] => [key(x, z), []]));
  for (let at = 0; at < corners.length; at += 4) levels.get(key((corners[at] ?? 0) * metres - half, (corners[at + 2] ?? 0) * metres - half))?.push(low + (corners[at + 1] ?? 0) / 65535 * (high - low));
  for (const { kind, x, y, z } of places) assert.ok(y > CLEAR.sea && levels.get(key(x, z))?.some((level) => Math.abs(level - y) < CLEAR.ground), `${kind} at ${x}, ${z} is off the land`);
});

test('the plants that were there stay as they are, and only kinds that already grow here are added', () => {
  const all = withTownPlants(track, dress), wide = Object.keys(PLANT_ROW).length;
  assert.equal(all.note, dress.note);
  assert.deepEqual(all.plants.subarray(0, dress.plants.length), dress.plants);
  assert.deepEqual(all.plants.subarray(dress.plants.length), plants);
  assert.equal(plants.length, places.length * wide);
  for (let row = 0; row < plants.length; row += wide) assert.ok(KINDS.some((kind) => dress.note.plants[plants[row + PLANT_ROW.piece] ?? -1]?.startsWith(`${kind}-`)));
  assert.equal(townPlants(track, ['agave-a']).length, 0);
});
