import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { clearPlants, CLEARINGS } from './clearings.ts';
import { DRESS, HOUSE_ROW, PLANT_ROW, type Dress, type DressNote } from './dress.ts';
import { createMirageUniforms } from './finish.ts';
import { buildFlora, FLORA, type SpeciesName } from './flora.ts';
import { POT } from './flora-pot.ts';
import { coarseLocator } from './ground-plan.ts';
import type { Kit, KitMesh, KitNote } from './kit.ts';
import type { LandNote } from './land.ts';
import { openPack, type Pack } from './pack.ts';
import { quayTop } from './harbour.ts';
import { HARBOUR_GREEN, harbourPlants, TERRACE_GREEN, terraceGrowths, terracePlants, TOWN_PLANTS, townPlants, withTownPlants } from './town-plants.ts';

await MeshoptDecoder.ready;

const MOST_TRIANGLES = 150_000, CLEAR = { wall: 0.7, road: 16, ground: 0.06, sea: 0 } as const, DRIVE = { step: 10, behind: 7, high: 3 } as const, KINDS = ['cypress', 'umbrella', 'olive', 'scrub'] as const satisfies readonly SpeciesName[];

function open<Note>(path: string): Pack<Note> {
  const file = readFileSync(`public/${path}`);
  return openPack<Note>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder);
}

const track = buildTrack(MIRAGE_COAST), pack = open<DressNote>(DRESS.file), part = (name: string): Float32Array => new Float32Array(pack.part(name));
const dress: Dress = { note: pack.note, rocks: part('rocks'), plants: part('plants'), houses: part('houses'), poles: part('poles') }, plants = Float32Array.from([...townPlants(track, dress.note.plants), ...terracePlants(track, dress.note.plants)]), planted = (growths: typeof TOWN_PLANTS.growths) => growths.flatMap(({ kind, spots }) => spots.map(([x, y, z, scale]) => ({ kind, x, y, z, scale }))), slopes = planted(TOWN_PLANTS.growths), places = [...slopes, ...planted(terraceGrowths(track))];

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
  const levels = new Map(slopes.map(({ x, z }): [number, number[]] => [key(x, z), []]));
  for (let at = 0; at < corners.length; at += 4) levels.get(key((corners[at] ?? 0) * metres - half, (corners[at + 2] ?? 0) * metres - half))?.push(low + (corners[at + 1] ?? 0) / 65535 * (high - low));
  for (const { kind, x, y, z } of slopes) assert.ok(y > CLEAR.sea && levels.get(key(x, z))?.some((level) => Math.abs(level - y) < CLEAR.ground), `${kind} at ${x}, ${z} is off the land`);
});

test('the trees on the quay stand on a terrace, with their roots in it and clear of its edge', () => {
  const TERRACES = [[-11, 10], [10, 29], [29, 48], [48, 68]] as const, EDGE = 1;
  for (const { kind, spots } of TERRACE_GREEN.growths) for (const [lateral, back, level, scale] of spots) {
    const [from, to] = TERRACES[level] ?? [0, 0];
    assert.ok(back > from + EDGE && back < to - EDGE && lateral > 18 && lateral < 235 && scale > 0.5 && scale < 1.3, `${kind} at ${lateral}, ${back}`);
  }
  const heights = new Set(terraceGrowths(track).flatMap(({ spots }) => spots.map(([, y]) => y)));
  for (const height of heights) assert.ok([0, 1, 2, 3].some((level) => quayTop(level) === height));
  assert.ok(TERRACE_GREEN.sunk > 0.05 && TERRACE_GREEN.sunk < 0.4);
});

const HARBOUR = { from: 1794, to: 1870, plaster: 14.7, setBack: 15.2, doors: [[1797.05, 1799.05], [1806.95, 1807.95], [1811.95, 1813.95], [1822.95, 1823.95], [1828.15, 1829.9], [1832.65, 1833.65], [1839.55, 1841.55], [1843.8, 1844.8], [1849.45, 1850.45], [1854.45, 1856.45], [1864.15, 1866.15]], posts: [[1829, 12.94], [1843, 12.94], [1857, 12.94], [1836, 13.1], [1850, 13.1], [1864, 13.1]] } as const, POT_WIDE = 0.242;

test('the harbour street gets trees in pots, bushes and climbing flowers, clear of the cars, the doors and the festival posts', () => {
  const street = HARBOUR_GREEN.growths.flatMap(({ kind, pot = 0, spots }) => spots.flatMap(([station, lateral, rise, scale]) => (lateral > 0 ? [{ kind, pot, station, lateral, rise, scale }] : [])));
  assert.ok(street.filter(({ kind }) => kind === 'olive').length >= 4 && street.filter(({ kind }) => kind === 'bougain').length >= 20);
  for (const { kind, pot, station, lateral, rise, scale } of street) {
    const foot = pot * POT_WIDE, crown = kind === 'olive' ? 2.3 * scale : foot;
    assert.ok(station > HARBOUR.from && station < HARBOUR.to, String(station));
    assert.ok(lateral - crown > WIDTH.wall, `${kind} at ${station} reaches the cars`);
    assert.ok(lateral + foot < (station < 1806 ? HARBOUR.setBack : HARBOUR.plaster), `${kind} at ${station} stands in the wall`);
    if (pot > 0) for (const [from, to] of HARBOUR.doors) assert.ok(station + foot < from || station - foot > to, `${kind} at ${station} blocks a door`);
    if (kind === 'bougain' && rise < 1.6) for (const [from, to] of HARBOUR.doors) assert.ok(station + 1.5 * scale < from || station - 1.5 * scale > to, `flowers at ${station} hang in front of a door`);
    if (kind === 'olive') for (const [at, side] of HARBOUR.posts) assert.ok(Math.hypot(at - station, side - lateral) > crown, `${kind} at ${station} grows through a post`);
    if (pot > 0) assert.ok(rise <= 0 && rise > -0.1);
  }
});

test('on the bay side the trees and flowers root in the bank and look over the wall', () => {
  for (const { kind, spots } of HARBOUR_GREEN.growths) for (const [station, lateral, rise, scale] of spots) if (lateral < 0) {
    assert.ok(lateral <= -13.8 && lateral > -17 && rise < -0.8 && rise > -2.2, `${kind} at ${station}`);
    if (kind === 'bougain') assert.ok(rise + 1.68 * scale > 1, `${station} hides behind the wall`);
  }
});

test('every potted plant stands in a pot of its own at the same place, and without the pot it is still planted', () => {
  const names = [...dress.note.plants, POT.piece], wide = Object.keys(PLANT_ROW).length, rows = harbourPlants(track, names), pots: number[] = [], potted = HARBOUR_GREEN.growths.reduce((sum, { pot, spots }) => sum + (pot === undefined ? 0 : spots.length), 0), every = HARBOUR_GREEN.growths.reduce((sum, { spots }) => sum + spots.length, 0);
  for (let row = 0; row < rows.length; row += wide) if (rows[row + PLANT_ROW.piece] === names.length - 1) pots.push(row);
  assert.equal(pots.length, potted);
  assert.equal(rows.length / wide, every + potted);
  for (const row of pots) {
    assert.equal(rows[row + PLANT_ROW.x], rows[row - wide + PLANT_ROW.x]);
    assert.equal(rows[row + PLANT_ROW.z], rows[row - wide + PLANT_ROW.z]);
    assert.ok((rows[row - wide + PLANT_ROW.y] ?? 0) > (rows[row + PLANT_ROW.y] ?? 0));
  }
  assert.equal(harbourPlants(track, dress.note.plants).length / wide, every);
  assert.equal(harbourPlants(track, ['grass-a']).length, 0);
});

test('the plants that were there stay as they are, and only kinds that already grow here and the pot are added', () => {
  const all = withTownPlants(track, dress), wide = Object.keys(PLANT_ROW).length, names = [...dress.note.plants, POT.piece];
  assert.deepEqual(all.note, { ...dress.note, plants: names });
  assert.deepEqual(all.plants.subarray(0, dress.plants.length), dress.plants);
  assert.deepEqual(all.plants.subarray(dress.plants.length, dress.plants.length + plants.length), plants);
  assert.deepEqual(all.plants.subarray(dress.plants.length + plants.length), harbourPlants(track, names));
  assert.equal(plants.length, places.length * wide);
  for (let row = 0; row < plants.length; row += wide) assert.ok(KINDS.some((kind) => dress.note.plants[plants[row + PLANT_ROW.piece] ?? -1]?.startsWith(`${kind}-`)));
  assert.equal(townPlants(track, ['agave-a']).length, 0);
});
