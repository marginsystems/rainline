import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { deckHeight, MIRAGE_COAST, SPAN, STATION } from '../../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { BRIDGE, bridgePlace, bridgeRail, cableHeight, planBridge, planHangers } from './bridge-plan.ts';
import { LAND } from './ground-plan.ts';
import { Steelwork } from './steelwork.ts';

const track = buildTrack(MIRAGE_COAST), HEADROOM = 7.5;

test('the bridge stands on the road it carries', () => {
  const place = bridgePlace(track);
  for (const station of [STATION.rampFrom, 1500, STATION.shoreFrom]) {
    const at = sampleAt(track, station), spot = new THREE.Vector3(3, 0, at.s).applyMatrix4(place);
    assert.ok(Math.hypot(spot.x - at.x - at.nx * 3, spot.z - at.z - at.nz * 3) < 0.05, `${station}`);
  }
});

test('no steel or concrete reaches into the space the car drives and jumps through', () => {
  const plan = planBridge(track), corner = new THREE.Vector3();
  for (const work of [plan.steel, plan.under, plan.concrete, plan.foundations, plan.footings]) {
    const position = work.geometry(new THREE.Matrix4()).getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      corner.fromBufferAttribute(position, i);
      if (corner.z < STATION.rampFrom - 4 || corner.z > STATION.shoreFrom || Math.abs(corner.x) > bridgeRail(track, corner.z) - 0.02) continue;
      const rise = corner.y - deckHeight(corner.z);
      assert.ok(rise < (corner.z < STATION.spanFrom ? 0.95 : 0.12) || rise > HEADROOM, `${corner.x.toFixed(1)} ${rise.toFixed(2)} ${corner.z.toFixed(1)}`);
    }
  }
});

test('the cable blocks stand in the sea on wide feet', () => {
  const plan = planBridge(track), { anchor, anchors } = BRIDGE, boxOf = (work: Steelwork): THREE.Box3 => new THREE.Box3().setFromBufferAttribute(work.geometry(new THREE.Matrix4()).getAttribute('position') as THREE.BufferAttribute);
  const feet = boxOf(plan.footings), sides = anchor.size[0] / 2 + anchor.lateral;
  assert.ok(feet.min.y < LAND.seaLevel - 2 && cableHeight(anchors[0]) - anchor.tall < LAND.seaLevel - 2, 'both reach well below the water');
  assert.ok(feet.max.y > LAND.seaLevel + 1 && feet.max.y < LAND.seaLevel + 2, 'the feet show above the waves');
  assert.ok(feet.max.x > sides + 2 && feet.min.x < -sides - 2 && feet.min.z < anchors[0] - anchor.size[1] * 0.64 && feet.max.z > anchors[1] + anchor.size[1] * 0.64);
});

test('the main cables run over both towers and stay above the railing between them', () => {
  const [near, far] = BRIDGE.towers;
  for (const tower of BRIDGE.towers) {
    assert.ok(Math.abs(cableHeight(tower) - SPAN.height - BRIDGE.tower.top - BRIDGE.cable.saddle) < 1e-9);
    assert.ok(Math.abs(cableHeight(tower - 0.01) - cableHeight(tower + 0.01)) < 0.05);
  }
  for (let station: number = near; station <= far; station += 1) assert.ok(cableHeight(station) - deckHeight(station) > 1.5, `${station}`);
});

test('every rope hangs straight down from the cable to the floor beams, one on each side', () => {
  const hangers = planHangers();
  assert.ok(hangers.length > 60 && hangers.length % 2 === 0);
  for (const { station, low, high } of hangers) assert.ok(high === cableHeight(station) && low < deckHeight(station) && high > low);
});

test('a steel member is a closed box that faces outward', () => {
  const work = new Steelwork(), middle = new THREE.Vector3(1, 2, 3), corner = new THREE.Vector3(), normal = new THREE.Vector3();
  work.member([1, 0, 3], [1, 4, 3], { wide: 0.8, deep: [1, 0.5] });
  const geometry = work.geometry(new THREE.Matrix4()), position = geometry.getAttribute('position'), normals = geometry.getAttribute('normal'), index = geometry.getIndex();
  assert.ok(index && index.count === 36);
  for (let i = 0; i < position.count; i++) assert.ok(corner.fromBufferAttribute(position, i).sub(middle).dot(normal.fromBufferAttribute(normals, i)) > 0);
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(position, index.getX(i + k)));
    assert.ok(a && b && c);
    assert.ok(b.sub(a).cross(c.sub(a)).dot(normal.fromBufferAttribute(normals, index.getX(i))) > 0);
  }
});
