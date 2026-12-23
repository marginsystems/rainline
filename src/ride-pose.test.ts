import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { VEHICLE_PHYS } from '../sim/coastline/spec.ts';
import { JUMP, MIRAGE_COAST, roadLift, ROOF, STATION } from '../sim/mirage/course.ts';
import { SUSPENSION, type RideSample } from '../sim/suspension.ts';
import { buildTrack, locate, sampleAt } from '../sim/track.ts';
import { wheelSurface } from '../sim/track-surface.ts';
import { createRidePose, RIDE_POSE } from './ride-pose.ts';

const track = buildTrack(MIRAGE_COAST), DT = 1 / 60, FLAT = 1000, HILL = 60;
const WHEELS = [-1, 1].flatMap((side) => [-1.3, 1.3].map((z) => ({ x: side * 0.8, z, rear: z < 0 })));
const rideOf = (bodyY: number, grounded: boolean): RideSample => ({ bodyY, grounded, landingSpeed: 0, sport: true, offsets: new Float32Array(4) });

function carAt(station: number): { readonly root: THREE.Object3D; readonly index: number } {
  const index = Math.round(station / track.spacing) % track.samples.length, sample = sampleAt(track, index), root = new THREE.Object3D();
  root.position.set(sample.x, 0, sample.z);
  root.rotation.y = Math.atan2(sample.tx, sample.tz);
  return { root, index: locate(track, sample.x, sample.z, index).index };
}

test('on the flat the car stays level at its ride height', () => {
  assert.equal(roadLift(FLAT), roadLift(FLAT + 10));
  const pose = createRidePose(), { root, index } = carAt(FLAT), ride = rideOf(wheelSurface(track, index, root.position.x, root.position.z), true);
  pose.reset(ride);
  for (let i = 0; i < 60; i++) { pose.settle(ride); pose.pose(root, track, index, ride, 40, 1, DT); }
  assert.ok(Math.abs(root.rotation.x) < 0.01, String(root.rotation.x));
  assert.equal(root.position.y, ride.bodyY);
});

test('on a hill the nose follows the grade of the road', () => {
  const pose = createRidePose(), { root, index } = carAt(HILL), ride = rideOf(wheelSurface(track, index, root.position.x, root.position.z), true), grade = (roadLift(HILL + 2) - roadLift(HILL - 2)) / 4;
  pose.reset(ride);
  for (let i = 0; i < 90; i++) { pose.settle(ride); pose.pose(root, track, index, ride, 40, 1, DT); }
  assert.ok(Math.abs(grade) > 0.02, String(grade));
  assert.ok(Math.abs(root.rotation.x + Math.atan(grade)) < 0.01, `${root.rotation.x} ${grade}`);
  assert.ok(Math.abs(pose.grade - grade) < 0.01, `${pose.grade} ${grade}`);
});

test('on the ramp the nose follows the slope and the wheels touch it', () => {
  const pose = createRidePose(), { root, index } = carAt((STATION.rampFrom + STATION.rampTo) / 2 + 6), ride = rideOf(wheelSurface(track, index, root.position.x, root.position.z), true);
  pose.reset(ride);
  for (let i = 0; i < 90; i++) { pose.settle(ride); pose.pose(root, track, index, ride, 60, 1, DT); }
  assert.ok(root.rotation.x < -0.03, String(root.rotation.x));
  const sample = pose.sample(track, index, root, WHEELS, ride);
  for (const offset of sample.offsets ?? []) assert.ok(Math.abs(offset) < 0.09, String(offset));
});

test('the height is drawn between two physics steps, so it never jumps', () => {
  const pose = createRidePose(), { root, index } = carAt(60);
  pose.reset(rideOf(1, false));
  pose.settle(rideOf(1, false));
  pose.pose(root, track, index, rideOf(2, false), 60, 0.25, DT);
  assert.equal(root.position.y, 1.25);
  assert.ok(Math.abs(root.rotation.x) <= RIDE_POSE.maxAirPitch);
});

test('the nose stays up while the front wheels leave the ramp and the train', () => {
  for (const [lip, tilt] of [[STATION.rampTo, 0.2], [STATION.roofTo, 0.2]] as const) {
    const pose = createRidePose();
    let height = 0;
    for (let station = lip - 20; station < lip + 20; station += 1) {
      const { root, index } = carAt(station), ground = wheelSurface(track, index, root.position.x, root.position.z), grounded = ground > 0;
      height = grounded ? ground : height + 0.1;
      const ride = rideOf(height, grounded);
      if (station === lip - 20) pose.reset(ride);
      pose.settle(ride);
      pose.pose(root, track, index, ride, 58, 1, DT);
      assert.ok(Math.abs(root.rotation.x) < tilt, `${station} ${root.rotation.x}`);
    }
  }
});

test('a hard landing never draws the body under the road', () => {
  const pose = createRidePose(), { root, index } = carAt(60), road = wheelSurface(track, index, root.position.x, root.position.z);
  pose.reset(rideOf(road + 1, false));
  for (const depth of [0.2, 0.4, 0.3, 0.1]) {
    const ride = rideOf(road - depth, true);
    pose.settle(ride);
    pose.pose(root, track, index, ride, 58, 1, DT);
    assert.ok(root.position.y > road - RIDE_POSE.squat - 1e-9, `${depth} ${root.position.y - road}`);
    for (const offset of pose.sample(track, index, root, WHEELS, ride).offsets) assert.ok(offset < SUSPENSION.wheelBump, String(offset));
  }
});

test('a car that hangs far below a deck is drawn where it is', () => {
  const pose = createRidePose(), { root, index } = carAt(60), road = wheelSurface(track, index, root.position.x, root.position.z), ride = rideOf(road - RIDE_POSE.liftFade[1] - 1, true);
  pose.reset(ride);
  pose.pose(root, track, index, ride, 58, 1, DT);
  assert.equal(root.position.y, ride.bodyY);
});

test('the drawn height never jumps, however deep the body sinks or when the wheels let go', () => {
  const pose = createRidePose(), { root, index } = carAt(60), road = wheelSurface(track, index, root.position.x, root.position.z), sink = 0.01, most = RIDE_POSE.liftSpeed * DT + sink;
  let last = road;
  const draw = (depth: number, grounded: boolean): void => {
    const ride = rideOf(road - depth, grounded);
    pose.settle(ride);
    pose.pose(root, track, index, ride, 58, 1, DT);
    assert.ok(Math.abs(root.position.y - last) <= most, `${depth} ${grounded} ${root.position.y - last}`);
    last = root.position.y;
  };
  pose.reset(rideOf(road, true));
  for (let depth = 0; depth < 0.5; depth += sink) draw(depth, true);
  for (let depth = 0.5; depth < 0.6; depth += sink) draw(depth, false);
  for (let depth = 0.6; depth < 2; depth += sink) draw(depth, true);
});

test('the lift keeps up with the fastest fall the jumps allow', () => {
  const [, heaviest] = JUMP.gravityScale, fall = Math.hypot(JUMP.shoreClimb, Math.sqrt(2 * VEHICLE_PHYS.earthGravity * heaviest * ROOF.height));
  assert.ok(RIDE_POSE.liftSpeed > fall * 1.2, String(fall));
  const pose = createRidePose(), { root, index } = carAt(60), road = wheelSurface(track, index, root.position.x, root.position.z);
  pose.reset(rideOf(road, true));
  for (let depth = fall * DT; depth < 0.5; depth += fall * DT) {
    const ride = rideOf(road - depth, true);
    pose.settle(ride);
    pose.pose(root, track, index, ride, 58, 1, DT);
    assert.ok(root.position.y > road - RIDE_POSE.squat - 1e-9, `${depth} ${root.position.y - road}`);
  }
});
