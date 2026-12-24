import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, roadLift, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { buildGate, GATE, gateCloth, gateFeet, gateHold, gateRopes, planTruss, tubeMatrix } from './arrivo.ts';
import { CLOTH, clothGeometry } from './festa-cloth.ts';
import { createMirageUniforms } from './finish.ts';
import type { LandmarkSite, LandmarkView } from './landmarks.ts';

const track = buildTrack(MIRAGE_COAST), HEADROOM = 5.5, road = frameAlong(track, GATE.station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });

function beside(x: number, y: number, z: number): { readonly lateral: number; readonly ahead: number; readonly up: number } {
  return { lateral: (x - road.x) * road.nx + (z - road.z) * road.nz, ahead: (x - road.x) * road.tx + (z - road.z) * road.tz, up: y - roadLift(GATE.station) };
}

test('the gate stands on the line, clear of the lanes and of the cars that slide along the wall', () => {
  for (const { from, to } of planTruss()) for (const [x, y, z] of [from, to]) {
    assert.ok(Math.abs(z) <= GATE.deep / 2 + 1e-9);
    assert.ok(Math.abs(x) > WIDTH.wall + 0.5 || y >= GATE.low - 1e-9, `${x}, ${y}`);
  }
  for (const piece of [...gateCloth(track).map(clothGeometry), ...gateFeet(track)]) {
    const at = piece.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const { lateral, ahead, up } = beside(at.getX(i), at.getY(i), at.getZ(i));
      assert.ok(Math.abs(ahead) < 1, `${ahead}`);
      assert.ok(Math.abs(lateral) > WIDTH.wall || up > HEADROOM, `${up.toFixed(1)} m up at ${lateral.toFixed(1)}`);
    }
  }
  for (const rope of gateRopes(track)) assert.ok(beside(...new THREE.Vector3().setFromMatrixPosition(rope).toArray()).up > HEADROOM);
});

test('every tube of the truss ends on another one', () => {
  const tubes = planTruss(), chords = tubes.filter(({ thick }) => thick === GATE.chord), laces = tubes.filter(({ thick }) => thick === GATE.lace);
  assert.equal(chords.length, 12);
  assert.ok(tubes.length < 420, `${tubes.length}`);
  const onChord = (at: readonly number[]): boolean => chords.some(({ from, to }) => {
    const a = new THREE.Vector3(...from), line = new THREE.Line3(a, new THREE.Vector3(...to)), spot = new THREE.Vector3(at[0], at[1], at[2]);
    return line.closestPointToPoint(spot, true, new THREE.Vector3()).distanceTo(spot) < 1e-6;
  });
  for (const { from, to } of laces) assert.ok(onChord(from) && onChord(to));
});

test('a tube lies between its two ends', () => {
  const at = new THREE.Vector3(0, 0.5, 0).applyMatrix4(tubeMatrix({ from: [1, 2, 3], to: [4, 2, 3], thick: 0.1 }, new THREE.Matrix4()));
  assert.ok(at.distanceTo(new THREE.Vector3(4, 2, 3)) < 1e-6);
});

test('the word is readable from both sides, and the two cloths meet at the lower hem without ever blowing through each other', () => {
  const [front, back] = gateCloth(track), { off, hem, size: [, tall] } = GATE.cloth, blown = (1 - CLOTH.push) * (CLOTH.gust[0] + CLOTH.gust[1]) * (1 + CLOTH.wake.gain);
  assert.ok(front && back);
  const facing = [front, back].map(({ place }) => new THREE.Vector3(0, 0, 1).transformDirection(place));
  assert.ok((facing[0]?.x ?? 0) * road.tx + (facing[0]?.z ?? 0) * road.tz < -0.98 && (facing[1]?.x ?? 0) * road.tx + (facing[1]?.z ?? 0) * road.tz > 0.98);
  const [low, other] = [front, back].map(({ place }) => new THREE.Vector3(0, -tall, 0).applyMatrix4(place));
  assert.ok(low && other && Math.abs(low.distanceTo(other) - hem * 2) < 1e-6);
  for (let down = 0; down <= 1.0001; down += 0.05) assert.ok(off + (hem - off) * down > gateHold(0.5, down) * blown, `${down}`);
});

test('the truss casts its shadow by day and is gone by night', () => {
  const { group, overlays = [], update } = buildGate({ track, shared: createMirageUniforms(), stage: {} } as unknown as LandmarkSite), [truss] = group.children;
  assert.ok(truss instanceof THREE.InstancedMesh && truss.castShadow && overlays.includes(truss) && group.children.length === 1);
  update({ night: 1 } as LandmarkView);
  assert.equal(group.visible, false);
  update({ night: 0.4 } as LandmarkView);
  assert.equal(group.visible, true);
});
