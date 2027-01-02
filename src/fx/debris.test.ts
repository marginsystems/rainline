import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { foldContact } from '../../sim/mirage/fold-ride.ts';
import { buildTrack, frameAlong } from '../../sim/track.ts';
import { STAGE_AWAKE } from '../render/stage.ts';
import { foldRoad } from '../world/mirage/fold-pose.ts';
import { DEBRIS, Debris } from './debris.ts';
import { SHARD } from './shards.ts';

const pieces = (plates: number): number => plates + Math.round(plates * DEBRIS.crumb.each);

test('debris has room for its colours from the start, so the first crash needs no new shader', () => {
  const debris = new Debris(), colours = debris.object.instanceColor;
  assert.equal(colours?.count, DEBRIS.capacity);
  debris.spawn(0, 0.5, 0, 1, 0, 8, 4, [new THREE.Color(0xff0000)]);
  assert.equal(debris.object.instanceColor, colours);
});

test('debris settles on the ground, expires old pieces while keeping newer ones, and clears cleanly', () => {
  const debris = new Debris();
  const red = new THREE.Color(0xff0000);
  const blue = new THREE.Color(0x0000ff);
  debris.spawn(0, 0.5, 0, 1, 0, 8, 4, [red]);
  assert.equal(debris.count, pieces(4));
  assert.equal(debris.object.count, pieces(4));

  for (let i = 0; i < 60; i++) debris.update(0.1);
  assert.equal(debris.count, pieces(4));

  debris.spawn(2, 0.5, 0, 0, 1, 6, 3, [blue]);
  assert.equal(debris.count, pieces(4) + pieces(3));

  for (let i = 0; i < 110; i++) debris.update(0.1);
  assert.equal(debris.count, pieces(3));
  assert.equal(debris.object.count, pieces(3));
  const kept = new THREE.Color();
  debris.object.getColorAt(0, kept);
  assert.ok(kept.b > 0.9 && kept.r < 0.1, `expected compacted blue debris, got ${kept.getHexString()}`);

  debris.clear();
  for (let i = 0; i < 20; i++) debris.update(DEBRIS.clearSeconds / 10);
  assert.equal(debris.count, 0);
  assert.equal(debris.object.count, 0);
});

const lots = (car?: { vx: number; vz: number }): Debris => {
  const debris = new Debris();
  for (let hit = 0; hit < 7; hit++) debris.spawn(0, 0.5, 0, 1, 0, 6, DEBRIS.maxPerHit, [new THREE.Color(0xe25616)], () => 0, car);
  return debris;
};

const stateOf = (debris: Debris, slot: number): { place: THREE.Vector3; turn: THREE.Quaternion; size: THREE.Vector3 } => {
  const matrix = new THREE.Matrix4(), place = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3();
  debris.object.getMatrixAt(slot, matrix);
  matrix.decompose(place, turn, size);
  return { place, turn, size };
};

test('what flies off a car is thin torn plate and crumbs of glass, never a block', () => {
  const debris = lots(), sizes = Array.from({ length: debris.count }, (_, slot) => stateOf(debris, slot).size);
  const plates = sizes.filter(({ x }) => x > DEBRIS.crumb.size[1]), lengths = plates.map(({ x }) => x).sort((a, b) => a - b), middle = lengths[Math.floor(lengths.length / 2)] ?? 0;
  assert.ok(plates.length > 60 && plates.every(({ x, y }) => y < 0.007 && x < 0.35), `${plates.length}`);
  assert.ok(middle > 0.06 && middle < 0.16, `${middle}`);
  assert.ok(sizes.length - plates.length > plates.length && sizes.every(({ x, y, z }) => x * y * z < 0.0006));
});

test('the pieces keep some of the speed of the car that lost them', () => {
  const debris = lots({ vx: 0, vz: 30 });
  for (let i = 0; i < 15; i++) debris.update(1 / 60);
  const along = Array.from({ length: debris.count }, (_, slot) => stateOf(debris, slot).place.z), mean = along.reduce((sum, z) => sum + z, 0) / along.length;
  assert.ok(mean > 3 && mean < 6.5 && Math.max(...along) < 30 * 0.25 + 1.5, `${mean}`);
});

const lowest = (debris: Debris, slot: number): number => {
  const matrix = new THREE.Matrix4(), point = new THREE.Vector3(), shape = debris.object.geometry.getAttribute('aShard'), corners = 24;
  debris.object.getMatrixAt(slot, matrix);
  let low = Infinity;
  for (const far of [0, ...SHARD.reach]) for (let k = 0; k < corners; k++) {
    const turn = k / corners * Math.PI * 2, x = Math.cos(turn) * far / 2, z = Math.sin(turn) * far / 2, along = (x * shape.getZ(slot) + z * shape.getW(slot)) * 2;
    for (const side of [-0.5, 0.5]) low = Math.min(low, point.set(x, side + (along ** 2 - SHARD.sag) * shape.getY(slot), z).applyMatrix4(matrix).y);
  }
  return low;
};

test('a piece lies down flat without a jump, and no part of its bent and torn outline ever sinks into the road or hangs over it', () => {
  const debris = lots(), up = new THREE.Vector3(), turns = Array.from({ length: debris.count }, (_, slot) => stateOf(debris, slot).turn);
  let quickest = 0;
  for (let frame = 0; frame < 360; frame++) {
    debris.update(1 / 60);
    turns.forEach((turn, slot) => {
      const now = stateOf(debris, slot).turn;
      quickest = Math.max(quickest, turn.angleTo(now));
      turn.copy(now);
      if (frame % 3 === 0) assert.ok(lowest(debris, slot) > DEBRIS.above - 1e-5, `${lowest(debris, slot)} in frame ${frame}`);
    });
  }
  assert.ok(quickest < 0.9, `${quickest}`);
  turns.forEach((turn, slot) => assert.ok(Math.abs(up.set(0, 1, 0).applyQuaternion(turn).y) > 0.999 && lowest(debris, slot) < DEBRIS.above + 0.004, `${lowest(debris, slot)} at rest`));
});

test('on the road that curls up into a wall the pieces fly up it with the car and come to lie on it', () => {
  const track = buildTrack(MIRAGE_COAST), PACE = 40, SECONDS = 0.2, REACH = [-6, 60] as const, FINE = 0.25, { above, plate } = DEBRIS, HIGHEST = above + plate.bow * plate.long[1] + plate.thick[1];
  for (const station of [850, 880, 910]) {
    const { x, z, tx, tz, nx, nz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), debris = new Debris(), { forward } = foldContact(track, station, 0);
    debris.spawn(x, 0.4, z, nx, nz, 6, DEBRIS.maxPerHit, [new THREE.Color(0xe25616)], () => 0, { vx: tx * PACE, vz: tz * PACE }, { under: foldRoad(track, station), station });
    const places = (): THREE.Vector3[] => Array.from({ length: debris.count }, (_, slot) => stateOf(debris, slot).place), first = places();
    for (let i = 0; i < SECONDS * 60; i++) debris.update(1 / 60);
    const flown = places().reduce((sum, place, slot) => sum + place.sub(first[slot] ?? place).dot(forward), 0) / debris.count;
    assert.ok((station > 900 || forward.y > 0.5) && flown > PACE * SECONDS * DEBRIS.carry[0] && flown < PACE * SECONDS, `${station}: ${flown}`);
    for (let i = 0; i < 8 * 60; i++) debris.update(1 / 60);
    const road = Array.from({ length: (REACH[1] - REACH[0]) / FINE }, (_, i) => foldContact(track, station + REACH[0] + i * FINE, 0));
    for (const place of places()) {
      const near = road.map(({ point, normal, forward: way }) => ({ along: Math.abs(way.x * (place.x - point.x) + way.y * (place.y - point.y) + way.z * (place.z - point.z)), stands: normal.x * (place.x - point.x) + normal.y * (place.y - point.y) + normal.z * (place.z - point.z) })).filter(({ stands }) => Math.abs(stands) < 1).sort((a, b) => a.along - b.along)[0];
      assert.ok(near && near.along < 1 && near.stands > 0 && near.stands < HIGHEST, `${station}: ${JSON.stringify(near)}`);
    }
  }
});

test('empty debris stays visible during boot warm-up and hides once the stage is awake', () => {
  const scene = new THREE.Scene(), debris = new Debris();
  scene.userData[STAGE_AWAKE] = false;
  scene.add(debris.object);
  debris.update(1 / 60);
  assert.equal(debris.object.visible, true);

  scene.userData[STAGE_AWAKE] = true;
  debris.update(1 / 60);
  assert.equal(debris.object.visible, false);

  debris.spawn(0, 0.5, 0, 1, 0, 8, 2, [new THREE.Color(0xff0000)]);
  assert.equal(debris.object.visible, true);

  debris.clear();
  for (let i = 0; i < 20; i++) debris.update(DEBRIS.clearSeconds / 10);
  assert.equal(debris.object.visible, false);
});
