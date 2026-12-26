import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { PUNCH } from '../../camera/boost-punch.ts';
import { CABIN } from '../../camera/cabin-view.ts';
import { CHASE } from '../../camera/chase-camera.ts';
import { createMirageUniforms } from './finish.ts';
import { LAND } from './ground-plan.ts';
import type { LandmarkSite } from './landmarks.ts';
import { poseAt, stepLaunch, type LaunchState } from './launch-plan.ts';
import { PAD } from './launch-puffs.ts';
import { flickerAt, inShownRange, LAUNCH_SITE, launchDay, legMatrix, mayAppear, missionAsked, siteTurn, stackPlace, strutMatrix } from './launch-site.ts';

const near = (a: THREE.Vector3, b: THREE.Vector3, room: number): void => assert.ok(a.distanceTo(b) < room, `${a.toArray()} is not ${b.toArray()}`);

test('the platform turns its long side to the ramp', () => {
  const [x, z] = LAUNCH_SITE.toward;
  near(new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), siteTurn), new THREE.Vector3(x, 0, z).normalize(), 1e-6);
});

test('the platform appears only where the tunnel, the city or the hills hide it', () => {
  for (const station of [600, 900, 1180, 2000]) assert.ok(mayAppear(station) && inShownRange(station));
  for (const station of [1000, 1050, 1300, 1408, 1600, 1800]) assert.ok(!mayAppear(station) && inShownRange(station));
  assert.ok(!inShownRange(100) && !inShownRange(2500));
});

test('a picture run can ask for the landing in its first lap', () => {
  assert.equal(missionAsked('?track=mirage&mission=2'), 2);
  for (const search of ['', '?mission=', '?mission=-1', '?mission=1.5', '?mission=moon']) assert.equal(missionAsked(search), 0);
});

test('open legs stand on the deck and each strut ends on its leg', () => {
  const tip = (share: number): THREE.Vector3 => new THREE.Vector3(0, LAUNCH_SITE.legLong, 0).applyMatrix4(legMatrix(45, share)), base = PAD.base - PAD.deck;
  assert.ok(Math.abs(tip(1).y + base) < 0.05);
  assert.ok(tip(0).y > 12);
  for (const share of [0, 0.4, 1]) near(new THREE.Vector3(0, 1, 0).applyMatrix4(strutMatrix(135, share)), new THREE.Vector3(0, LAUNCH_SITE.legLong * LAUNCH_SITE.strutShare, 0).applyMatrix4(legMatrix(135, share)), 0.01);
});

test('the ship stands on the table, leans into its arc and a landing booster comes down beside it', () => {
  const [x, z] = LAUNCH_SITE.place, stand = stackPlace({ climb: 0, height: 0, aside: 0 }), high = stackPlace({ climb: 900, height: 0, aside: 0 }), landing = stackPlace({ climb: 0, height: 80, aside: 20 });
  near(stand.base, new THREE.Vector3(x, LAND.seaLevel + PAD.base, z), 1e-6);
  near(stand.up, new THREE.Vector3(0, 1, 0), 1e-6);
  assert.ok(high.base.y > stand.base.y + 300 && high.up.y < 0.7);
  assert.ok(Math.abs(landing.base.y - stand.base.y - 80) < 1e-6 && Math.hypot(landing.base.x - x, landing.base.z - z) > 19);
  assert.ok(landing.up.dot(landing.base.clone().sub(stand.base).setY(0)) > 0);
  assert.ok(stackPlace({ climb: 0, height: 1000, aside: 160 }).up.angleTo(stand.up) < LAUNCH_SITE.leanIn);
});

test('the landing booster falls into the picture over its top edge, in every view and at every speed', () => {
  const track = buildTrack(MIRAGE_COAST), lens = Math.max(CHASE.fov + CHASE.fovAtSpeed, CHASE.hoodFov + CHASE.fovAtSpeed * CHASE.hoodFovSpeedShare, CABIN.fov + CABIN.fovAtSpeed) + CHASE.shiftKickFov + PUNCH.fov + PUNCH.jolt.fov + PUNCH.swell.fov;
  for (const speed of [20, 26, 36, 50, 62, 74]) {
    let state: LaunchState | null = null, before: THREE.Vector3 | null = null;
    for (let station = 540; station < 1500; station += speed / 60) {
      state = stepLaunch(state, { dt: 1 / 60, lap: 2, station, speed });
      const pose = poseAt(state), { x, z } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
      if (!pose.booster) continue;
      const way: THREE.Vector3 = stackPlace(pose).base.sub(new THREE.Vector3(x, roadLift(station) + CHASE.hoodHeight, z)).normalize();
      if (before) assert.ok(way.angleTo(before) < 0.005, `${speed} m/s jumped at ${station}`);
      else assert.ok(THREE.MathUtils.radToDeg(Math.asin(way.y)) > lens / 2 + 2, `${speed} m/s came in at ${station}`);
      before = way;
    }
    assert.ok(before);
  }
});

test('the fire flickers a little and never dies', () => {
  for (let i = 0; i < 200; i++) assert.ok(Math.abs(flickerAt(i / 37) - 1) < 0.13);
});

test('until its files have arrived the launch shows nothing and lights nothing', () => {
  const shared = createMirageUniforms(), landmark = launchDay({ shared, stage: { settleIn: () => Promise.resolve() } } as unknown as LandmarkSite), eye = new THREE.Vector3(147, 8, 299), drawn: string[] = [];
  for (let i = 0; i < LAUNCH_SITE.waitFrames - 2; i++) landmark.update({ dt: 1 / 60, lap: 1, station: 1340 + i, speed: 60, night: 1, dusk: 0, shelter: 0, yaw: 0, eye, car: eye });
  landmark.group.traverseVisible((object) => { if (object instanceof THREE.Mesh) drawn.push(object.name); });
  assert.deepEqual(drawn, []);
  assert.equal(shared.uBlaze.value.r, 0);
  assert.deepEqual(landmark.voices?.map(({ sound, takes }) => [sound, takes]), [['far-launch', 0]]);
});
