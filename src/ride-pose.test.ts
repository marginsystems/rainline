import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { JUMP, MIRAGE_COAST, RAMP, roadLift, SPAN, STATION } from '../sim/mirage/course.ts';
import { createCraft } from '../sim/mirage/craft.ts';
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

test('a barrel roll is drawn between two physics steps, and its end is the attitude it started from', () => {
  const pose = createRidePose(), { root, index } = carAt(60), craft = { ...createCraft(), lead: 1, pitch: 0.1 }, turn = (spin: number): number => -Math.PI * 2 * spin * spin * (3 - 2 * spin);
  const ride = { ...rideOf(20, false), craft };
  craft.spin = 0.4;
  pose.settle(ride);
  Object.assign(craft, { spin: 0.5, pitch: 0.3 });
  pose.pose(root, track, index, ride, 60, 0.25, DT);
  assert.ok(Math.abs(root.rotation.z - (turn(0.4) + (turn(0.5) - turn(0.4)) / 4)) < 1e-9, `${root.rotation.z}`);
  assert.ok(Math.abs(root.rotation.x - 0.15) < 1e-9, `${root.rotation.x}`);
  craft.spin = 0.98;
  pose.settle(ride);
  craft.spin = 0;
  pose.pose(root, track, index, ride, 60, 0.5, DT);
  assert.ok(Math.abs(Math.sin(root.rotation.z)) < 0.01 && Math.cos(root.rotation.z) > 0.99 && root.rotation.z < -6, `${root.rotation.z}`);
});

test('the nose stays up while the front wheels leave the ramp', () => {
  for (const [lip, tilt] of [[STATION.rampTo, 0.2]] as const) {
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

function leap(speed: number, turn: number): { readonly nose: number; readonly roll: number; readonly airborne: boolean; readonly lowest: number }[] {
  const pose = createRidePose(), gravity = 9.81 * JUMP.gravityScale[0], shown = [];
  let station = STATION.rampFrom - 20, height = 0, climb = 0, airborne = false;
  for (let frame = 0; frame < 200; frame++) {
    station += speed * DT;
    const { root, index } = carAt(station), ground = wheelSurface(track, index, root.position.x, root.position.z), coasting = height + climb * DT;
    root.rotation.y += turn * frame * DT;
    if (!airborne && frame > 0 && ground < coasting - 0.2) {
      airborne = true;
      climb = JUMP.climb;
    }
    if (airborne) {
      climb -= gravity * DT;
      height += climb * DT;
      if (height <= ground) airborne = false;
    }
    if (!airborne) {
      climb = frame > 0 ? Math.max(ground - height, 0) / DT : 0;
      height = ground;
    }
    const ride = rideOf(height, !airborne);
    if (frame === 0) pose.reset(ride);
    pose.settle(ride);
    pose.pose(root, track, index, ride, speed, 1, DT);
    const lowest = Math.min(...WHEELS.map(({ x, z }) => new THREE.Vector3(x, 0, z).applyEuler(root.rotation).add(root.position)).map((at) => at.y - wheelSurface(track, index, at.x, at.z)));
    shown.push({ nose: -root.rotation.x, roll: root.rotation.z, airborne, lowest });
  }
  return shown;
}

test('in the air the nose follows the arc and the car leans out of the turn it came from', () => {
  for (const turn of [-0.05, 0.05]) {
    const flight = leap(62, turn).filter(({ airborne }) => airborne), noses = flight.map(({ nose }) => nose), rolls = flight.map(({ roll }) => roll * Math.sign(turn));
    assert.ok(flight.length > 60, String(flight.length));
    assert.ok(Math.max(...noses.slice(0, 20)) > 0.1 && Math.min(...noses.slice(-20)) < -0.01, `${Math.max(...noses)} ${Math.min(...noses)}`);
    assert.ok(Math.max(...rolls) > RIDE_POSE.airRoll.most * 0.8 && Math.min(...rolls) > -0.01, `${Math.max(...rolls)} ${Math.min(...rolls)}`);
  }
});

test('a straight jump leans the car at once, by small steps, so it is never level from behind', () => {
  const flight = leap(62, 0).filter(({ airborne }) => airborne).map(({ roll }) => Math.abs(roll)), { least, quickest } = RIDE_POSE.airRoll;
  assert.ok(flight.slice(8, -12).every((roll) => roll > least * 0.8), flight.map((roll) => roll.toFixed(3)).join(' '));
  for (const [at, roll] of flight.entries()) assert.ok(Math.abs(roll - (flight[at - 1] ?? roll)) < quickest * DT + 1e-9, `${at}`);
});

test('no frame of a jump turns the car by a jerk, and it comes down level on its wheels', () => {
  for (const speed of [JUMP.clears + 1, 57, 64, 72]) {
    const frames = leap(speed, 0.05), landed = frames.findIndex(({ airborne }, at) => !airborne && (frames[at - 1]?.airborne ?? false));
    assert.ok(landed > 0, String(speed));
    for (const [at, { nose, roll, lowest }] of frames.entries()) {
      const before = frames[at - 1];
      if (before) assert.ok(Math.max(Math.abs(nose - before.nose), Math.abs(roll - before.roll)) < 0.012, `${speed} m/s, frame ${at}: ${nose - before.nose} ${roll - before.roll}`);
      if (at >= landed - 1) assert.ok(lowest > -0.05, `${speed} m/s, frame ${at}: ${lowest}`);
    }
    const down = frames[landed];
    assert.ok(down && Math.abs(down.roll) < 0.012 && Math.abs(down.nose) < 0.03, `${speed}: ${down?.roll} ${down?.nose}`);
  }
});

test('a crest that only lightens the car does not make it lean', () => {
  const pose = createRidePose(), { root, index } = carAt(60), road = wheelSurface(track, index, root.position.x, root.position.z);
  pose.reset(rideOf(road, true));
  for (let frame = 0; frame < 40; frame++) {
    const ride = rideOf(road + Math.max(0, frame - 4) * DT, frame < 5);
    pose.settle(ride);
    pose.pose(root, track, index, ride, 58, 1, DT);
    assert.ok(Math.abs(root.rotation.z) < 0.001, `${frame} ${root.rotation.z}`);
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
  assert.ok(SPAN.height >= RAMP.height, 'a jump that lands higher than it leaves never falls faster than it rose');
  const fall = JUMP.climb;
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
