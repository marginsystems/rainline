import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mod } from '../../sim/math.ts';
import { OPENING, OpeningShot, sweepTurn, throughKeys, type ShotPose } from './opening-shot.ts';

const pose = (x: number, y: number, z: number, fov: number): ShotPose => ({ position: new THREE.Vector3(x, y, z), target: new THREE.Vector3(0, 0.7, 0), fov });
const CHASE: ShotPose = { position: new THREE.Vector3(0, 1.72, -4.55), target: new THREE.Vector3(0, 0.88, 3.4), fov: 56 };

function run(angle: number, dt: number, skipAt = Infinity): { readonly shots: ShotPose[]; readonly seconds: number } {
  const shot = new OpeningShot(), start = pose(Math.sin(angle) * 7.4, 1.6, Math.cos(angle) * 7.4, 40), shots: ShotPose[] = [pose(...start.position.toArray(), start.fov)];
  shot.play(start);
  let seconds = 0;
  while (shot.active) {
    if (seconds >= skipAt) shot.skip();
    const out = pose(0, 0, 0, 0);
    shot.step(CHASE, 0, 0, 0, dt, out);
    shots.push(out);
    seconds += dt;
  }
  return { shots, seconds };
}

test('from any orbit the opening shot rises behind the car, never goes through it, and ends on the chase view', () => {
  for (let angle = 0; angle < Math.PI * 2; angle += 0.37) {
    const { shots, seconds } = run(angle, 1 / 60), last = shots.at(-1);
    assert.ok(last && last.position.distanceTo(CHASE.position) < 1e-9 && last.target.distanceTo(CHASE.target) < 1e-9 && Math.abs(last.fov - CHASE.fov) < 1e-9);
    assert.ok(Math.abs(seconds - OPENING.seconds) < 0.05);
    let pace = 0;
    for (const [i, shot] of shots.entries()) {
      const before = shots[i - 1] ?? shot, stride = shot.position.distanceTo(before.position);
      assert.ok(stride < 0.8 && Math.abs(stride - pace) < 0.09, `${angle} ${i} ${stride} ${pace}`);
      pace = stride;
      assert.ok(Math.hypot(shot.position.x, shot.position.z) > 2.9 && Math.abs(shot.position.x) < 10.5);
    }
    const reveal = shots.slice(Math.round(OPENING.seconds * OPENING.behindBy * 60), Math.round(OPENING.seconds * OPENING.settleFrom * 60));
    assert.ok(reveal.length > 10 && reveal.every(({ position, target }) => position.z < -9 && Math.abs(position.x) < 0.3 && position.y > 4 && target.z > 25 && Math.abs(target.x) < 0.1));
  }
});

test('a key hurries the shot along the same path and is done in under a second', () => {
  const { seconds, shots } = run(2.5, 1 / 60, 0.3);
  assert.ok(seconds < 1.3, String(seconds));
  assert.ok(shots.every(({ position }) => Math.hypot(position.x, position.z) > 2.9));
});

test('the turn always takes the short way round to the tail', () => {
  for (let from = -7; from < 7; from += 0.31) {
    const turn = sweepTurn(from);
    assert.ok(Math.abs(turn) <= Math.PI + 1e-9);
    assert.ok(Math.abs(mod(from + turn, Math.PI * 2) - Math.PI) < 1e-9);
  }
});

test('the keys are met and stay inside their range', () => {
  const keys = [[0, 7], [0.3, 13], [0.7, 3.5], [1, 4.6]] as const;
  for (const [at, value] of keys) assert.ok(Math.abs(throughKeys(at, keys) - value) < 1e-9);
  for (let t = 0; t <= 1; t += 0.01) assert.ok(throughKeys(t, keys) >= 3.5 - 1e-9 && throughKeys(t, keys) <= 13 + 1e-9);
});

test('after a restart, with the camera still far down the road, the shot begins high behind the grid', () => {
  const shot = new OpeningShot(), out = pose(0, 0, 0, 0);
  shot.play(pose(900, 3, -1400, 70));
  shot.step(CHASE, 0, 0, 0, 1 / 60, out);
  assert.ok(Math.abs(out.position.x) < 0.1 && out.position.z < -10 && out.position.y > 4 && Math.abs(out.fov - OPENING.crane.fov[0]) < 1);
});
