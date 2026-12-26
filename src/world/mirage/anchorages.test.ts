import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack, type Track } from '../../../sim/track.ts';
import { ANCHORAGES, ANCHORED, floats, headingAt, KINDS, MOORINGS, planFleet, type BoatKind } from './anchorages.ts';
import { boatMatrix } from './fleet.ts';
import { coarseLocator } from './ground-plan.ts';
import { HARBOUR, harbourPlace } from './harbour.ts';
import { hullAway } from './hull-map.ts';
import type { LandNote } from './land.ts';
import { openPack } from './pack.ts';
import { portMatrix } from './port.ts';
import { lineAway, seaLine } from './sea-line.ts';
import { depthAt } from './water.ts';

await MeshoptDecoder.ready;

const bytes = (path: string): ArrayBuffer => new Uint8Array(readFileSync(path)).buffer;
const shore = new Uint8Array(openPack<LandNote>(bytes('public/mirage/coast/land.bin'), MeshoptDecoder).part('shore'));
const track = buildTrack(MIRAGE_COAST), fleet = planFleet(track, shore), bay = fleet.filter(({ moored }) => !moored), locate = coarseLocator(track);
const BERTH = { clear: 0.9, near: 1.6, deep: 1 } as const;

function lineSide({ samples }: Track, x: number, z: number): number {
  let least = Infinity, side = 0;
  for (const sample of samples) {
    const away = Math.hypot(sample.x - x, sample.z - z);
    if (sample.s < 1700 || sample.s > SKY.closes || away >= least) continue;
    least = away;
    side = (x - sample.x) * sample.nx + (z - sample.z) * sample.nz;
  }
  return side;
}

test('every planned boat finds open water, clear of the road, the port and the others', () => {
  const port = portMatrix().invert(), place = new THREE.Vector3(), { from, to, sea } = ANCHORED.port, planned = ANCHORAGES.flatMap(({ boats }) => boats.flat()).length + MOORINGS.guides.length;
  assert.ok(bay.length >= planned && bay.length <= planned + 10, `${bay.length} of ${planned}`);
  bay.forEach((boat, i) => {
    const { x, z, kind } = boat;
    assert.ok(floats(shore, x, z, kind), `boat ${i} is aground`);
    assert.ok(Math.abs(locate(x, z).lateral) >= ANCHORED.road, `boat ${i} is on the road`);
    place.set(x, 0, z).applyMatrix4(port);
    assert.ok(place.x < from || place.x > to || place.z > sea, `boat ${i} lies at the quay of the port`);
    for (const other of fleet) {
      if (other === boat) continue;
      place.set(other.x, 0, other.z).applyMatrix4(boatMatrix(boat).invert());
      const room = hullAway(place.x, place.z, kind) * boat.size - KINDS[other.kind].half * other.size;
      assert.ok(boat.raft >= 0 && other.raft === boat.raft ? room > 0.1 : room > 3, `boat ${i} touches another: ${room}`);
    }
  });
});

test('the boats lie in groups with empty water between them, not evenly over the bay', () => {
  const next = bay.map(({ x, z }) => Math.min(...bay.filter((other) => other.x !== x || other.z !== z).map((other) => Math.hypot(other.x - x, other.z - z)))).sort((a, b) => a - b), cell = 40, held = new Map<string, number>();
  let wet = 0;
  for (const { x, z } of bay) held.set(`${Math.floor(x / cell)} ${Math.floor(z / cell)}`, (held.get(`${Math.floor(x / cell)} ${Math.floor(z / cell)}`) ?? 0) + 1);
  for (let x = -480; x < 440; x += cell) for (let z = -320; z < 320; z += cell) if (depthAt(shore, x + cell / 2, z + cell / 2) > ANCHORED.floats.metres) wet++;
  assert.ok(held.size < wet * 0.3, `${held.size} of ${wet}`);
  assert.ok((next[Math.floor(next.length / 4)] ?? 0) < 14 && (next.at(-1) ?? 0) > 50, `${next[Math.floor(next.length / 4)]} ${next.at(-1)}`);
  assert.ok(new Set(bay.filter(({ raft }) => raft >= 0).map(({ raft }) => raft)).size >= 5);
});

test('boats of four kinds and many sizes swing to one wind', () => {
  const kinds = new Map<BoatKind, number>();
  for (const { kind } of fleet) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  assert.equal(kinds.size, 4);
  for (const [kind, count] of kinds) assert.ok(count >= 4 && count < fleet.length * 0.6, `${kind} ${count}`);
  const sizes = bay.filter(({ kind }) => kind === 'fisher').map(({ size }) => size), { swing, veer, yaw } = ANCHORED.wind;
  assert.ok(Math.max(...sizes) > Math.min(...sizes) * 1.5);
  for (const boat of bay) {
    assert.ok(Math.abs(boat.yaw - headingAt(boat.x, boat.z)) < swing + 0.05 && Math.abs(boat.yaw - yaw) < swing + veer + 0.05);
    assert.ok(KINDS[boat.kind].paints.includes(boat.paint));
  }
});

test('the way of the plane and the speedboat stays free, with a few boats close beside it to show the speed', () => {
  const line = seaLine(track), away = fleet.map(({ x, z }) => lineAway(line, x, z, 1700, SKY.closes)), sides = new Set<number>();
  away.forEach((metres, i) => assert.ok(metres >= 34, `boat ${i} lies ${metres} m from the middle of the way`));
  fleet.forEach((boat, i) => assert.ok(lineAway(line, boat.x, boat.z, SKY.nose, SKY.leaps + 40) >= 24, `boat ${i} lies under the ramp`));
  const guides = fleet.filter((_, i) => (away[i] ?? 0) < 45.5);
  assert.ok(guides.length >= MOORINGS.guides.length, String(guides.length));
  for (const { x, z } of guides) sides.add(Math.sign(lineSide(line, x, z)));
  assert.equal(sides.size, 2);
});

test('the boats at the harbour wall lie with their stern to it, side by side', () => {
  const wall = harbourPlace(track), [ox, oz] = wall.place(0, 0), [ix, iz] = wall.place(0, 1), corner = new THREE.Vector3(), moored = fleet.filter((boat) => boat.moored), front = HARBOUR.quay.back - HARBOUR.quay.deep / 2;
  const behind = (x: number, z: number): number => (x - ox) * (ix - ox) + (z - oz) * (iz - oz);
  assert.ok(moored.length > 15, String(moored.length));
  moored.forEach((boat, i) => {
    for (const side of [-1, 1]) {
      corner.set(side * KINDS[boat.kind].half * 0.78, 0, -KINDS[boat.kind].stern).applyMatrix4(boatMatrix(boat));
      assert.ok(behind(corner.x, corner.z) < front - BERTH.clear && behind(corner.x, corner.z) > front - BERTH.near, `boat ${i} ${behind(corner.x, corner.z)}`);
    }
    assert.ok(depthAt(shore, boat.x, boat.z) > BERTH.deep, `boat ${i} is aground`);
    const next = moored[i + 1];
    if (next) assert.ok(Math.hypot(next.x - boat.x, next.z - boat.z) > boat.size * KINDS[boat.kind].half + next.size * KINDS[next.kind].half + 0.3, `boat ${i} touches its neighbour`);
  });
});
