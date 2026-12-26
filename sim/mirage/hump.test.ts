import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COUNTDOWN } from '../../src/start-countdown.ts';
import { createCar } from '../car.ts';
import { createKeyboardDriver } from '../circuit-driver.ts';
import { buildTrack } from '../track.ts';
import { createCourseDrive } from './course-drive.ts';
import { crestHeight, MIRAGE_COAST } from './course.ts';
import { followHump, fullyHumped, HUMP, HUMP_DONE, HUMP_WAVE, humpBegins, humped, humpFull, humpHeight, humpPhase, humpRise, humpSeconds, settleHump } from './hump.ts';
import { createRivals } from './rivals.ts';
import { drivenTrack } from './swell.ts';

const STEP = 1 / 120, GRID = -14, stands = Number.POSITIVE_INFINITY;

test('the road is flat until the countdown, and the hill joins it without a step or a kink', () => {
  const plain = buildTrack(MIRAGE_COAST);
  settleHump(GRID);
  for (let station = 0; station < 260; station += 1) {
    assert.equal(humpRise(station, humpSeconds()), 0);
    assert.equal(humped(plain).relief?.height(station, 3, 0), plain.relief?.height(station, 3, 0));
  }
  let last = 0, steepest = 0;
  for (let station = HUMP.from; station <= HUMP.to; station += 0.1) {
    const height = humpHeight(station);
    steepest = Math.max(steepest, Math.abs(height - last) / 0.1);
    last = height;
  }
  assert.ok(steepest < 0.27 && last < 0.001, `${steepest} ${last}`);
  assert.equal(humpHeight((HUMP.crown + HUMP.flat) / 2), HUMP.height);
  for (const station of [40, 74, 90, 140]) assert.ok(Math.abs(humpFull(station) + crestHeight(station) - humpHeight(station)) < 1e-9, 'the small crest is part of the hill, not on top of it');
});

test('the far end moves first, all of it moves by GO, and it comes to rest exactly at its full height', () => {
  assert.equal(HUMP_WAVE.go, COUNTDOWN.seconds + COUNTDOWN.leadSeconds);
  for (let station = HUMP.from + 1; station < HUMP.crown; station += 1) assert.ok(humpBegins(station) < humpBegins(station - 1));
  for (let station = HUMP.from; station <= HUMP.to; station += 1) {
    assert.ok(humpBegins(station) <= HUMP_WAVE.go + 0.05, `${station} begins at ${humpBegins(station)}`);
    assert.equal(humpRise(station, HUMP_WAVE.wakes), 0);
    assert.ok(Math.abs(humpRise(station, HUMP_DONE) - humpFull(station)) < 1e-9 && Math.abs(humpRise(station, stands) - humpFull(station)) < 1e-9);
    let last = 0;
    for (let seconds = HUMP_WAVE.wakes; seconds <= HUMP_DONE; seconds += 1 / 60) {
      const height = humpRise(station, seconds);
      assert.ok(Math.abs(height - last) < 0.6, `${station} moves ${height - last} m in one frame`);
      last = height;
    }
  }
});

test('the clock waits in the lobby and while paused, runs with the countdown and is set again by every reset', () => {
  settleHump(GRID);
  followHump(GRID, 'waits', 5);
  assert.equal(humpSeconds(), 0);
  followHump(GRID, 'counts', 2.5);
  followHump(GRID, 'waits', 5);
  assert.equal(humpSeconds(), 2.5);
  followHump(GRID, 'races', 0.25);
  assert.equal(humpSeconds(), HUMP_WAVE.go + 0.25);
  settleHump(60);
  assert.equal(humpSeconds(), stands);
  followHump(HUMP.until, 'races', STEP);
  assert.equal(humpSeconds(), 0);
  settleHump(1000);
  assert.equal(humpSeconds(), 0);
  settleHump(GRID);
});

test('the hill stays up under a car that is far behind, and once it is flat it never comes back under one', () => {
  settleHump(60);
  followHump(900, 'races', STEP, 150);
  settleHump(880);
  assert.equal(humpSeconds(), stands);
  followHump(900, 'races', STEP, HUMP.to);
  assert.equal(humpSeconds(), 0);
  followHump(900, 'races', STEP, 150);
  assert.equal(humpSeconds(), 0);
  settleHump(GRID);
});

test('tyres leave no marks on the hill, which is gone when the car comes round again', () => {
  const { relief } = drivenTrack(MIRAGE_COAST), passing = (station: number): boolean => relief?.passing?.(station) ?? false;
  settleHump(60);
  assert.deepEqual([10, 60, 150, 400].map(passing), [false, true, true, false]);
  followHump(HUMP.until, 'races', STEP);
  assert.ok(!passing(60));
  assert.equal(buildTrack(MIRAGE_COAST).relief?.passing, undefined);
  settleHump(GRID);
});

test('nobody drives onto a piece of road that still moves', () => {
  const track = drivenTrack(MIRAGE_COAST), field = createRivals(track);
  settleHump(GRID);
  field.reset(GRID, 0);
  const rider = { distance: GRID, lateral: 0, speed: 0 };
  let met = 0;
  for (let time = 0; rider.distance < 240; time += STEP) {
    followHump(rider.distance, 'races', STEP);
    rider.speed = Math.min(62, rider.speed + 16 * STEP);
    rider.distance += rider.speed * STEP;
    field.step(rider, null, STEP);
    for (const { distance } of [rider, ...field.rivals]) if (distance > HUMP.from && distance < HUMP.to && Math.abs(humpFull(distance)) > 0.02) {
      met++;
      assert.equal(humpPhase(distance, humpSeconds()), 1, `${distance} at ${time}`);
    }
  }
  assert.ok(met > 1000);
  settleHump(GRID);
});

test('the car takes off over the crown for a moment, lands softly and never leaves the road', async () => {
  for (const boost of [false, true]) {
    const track = drivenTrack(MIRAGE_COAST), course = await createCourseDrive(track, true), car = createCar(track), pilot = createKeyboardDriver(course.circuit, { reactionSeconds: 0.1, pace: 1.15, drifts: false, tapSeconds: 0.1, tapPastMetres: 0, random: () => 0.5 });
    course.reset(car);
    let aloft = 0, longest = 0, hardest = 0, over = 0;
    for (let time = 0; time < 12 && car.distance < 260; time += STEP) {
      followHump(car.distance, 'races', STEP);
      course.step(car, { ...pilot(car, STEP), throttle: 1, boost }, course.circuit, STEP, 0);
      const { ride } = course;
      over = Math.max(over, ride.bodyY - (track.relief?.height(car.distance, car.lateral, 0) ?? 0));
      if (ride.grounded) {
        if (aloft > 0) hardest = Math.max(hardest, ride.landingSpeed);
        aloft = 0;
      } else aloft += STEP;
      longest = Math.max(longest, aloft);
      assert.ok(!car.wallContact, `${car.distance}`);
    }
    assert.ok(car.distance >= 260);
    assert.ok(longest > 0.2 && longest < 0.6, `${longest} s aloft`);
    assert.ok(hardest < 8 && over < 2.5, `lands at ${hardest} m/s from ${over} m`);
    course.dispose();
  }
  settleHump(GRID);
});

test('with the hill fully up the road is the plain road plus the hill', () => {
  const plain = buildTrack(MIRAGE_COAST), { relief } = fullyHumped(plain);
  for (let station = 0; station < plain.length; station += 7) assert.ok(Math.abs((relief?.height(station, 2, 0) ?? 0) - (plain.relief?.height(station, 2, 0) ?? 0) - humpFull(station)) < 1e-9);
});
