import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar } from '../car.ts';
import { createKeyboardDriver } from '../circuit-driver.ts';
import { createCircuitDrive } from '../coastline/race.ts';
import { buildTrack, minimumRadius } from '../track.ts';
import { CLIMBS, COURSE_METRES, courseHeight, deckHeight, MIRAGE_COAST, roadGrade, roadLift, SPAN, STATION, VOID } from './course.ts';

const track = buildTrack(MIRAGE_COAST);

test('the course is one short closed lap with room to drift', () => {
  assert.ok(track.length > 2500 && track.length < 2700);
  assert.ok(minimumRadius(track) > 110);
  const first = track.samples[0], last = track.samples[track.samples.length - 1];
  assert.ok(first && last && Math.hypot(first.x - last.x, first.z - last.z) < 2);
});

test('the coast road climbs and dips, and the wet city stays level for its reflections', () => {
  assert.ok(Math.abs(track.length - COURSE_METRES) < 0.05);
  const heights = Array.from({ length: Math.floor(track.length) }, (_, station) => roadLift(station));
  assert.ok(Math.max(...heights) - Math.min(...heights) > 15);
  for (let station = 0; station < track.length; station++) assert.ok(Math.abs(roadGrade(station)) < 0.13, `grade at ${station}`);
  for (const station of [640, 700, 1200, 1500, 1780, 1836]) assert.equal(roadLift(station), 0);
  for (const [station, height] of CLIMBS) assert.ok(Math.abs(roadLift(station % COURSE_METRES) - height) < 0.01);
  assert.ok(Math.abs(roadLift(track.length - 0.01) - roadLift(0)) < 0.01);
});

test('the crests, the ramp and the bridge rise above the road', () => {
  for (const crest of STATION.crests) assert.ok(courseHeight(crest + 12, 0, 0) - roadLift(crest + 12) > 0.5);
  assert.ok(courseHeight(STATION.rampTo - 1, 0, 0) > 2.5);
  assert.equal(courseHeight(STATION.rampTo - 1, 9, 0), 0);
  assert.equal(courseHeight(STATION.rampTo + 10, 0, 0), VOID);
  assert.equal(courseHeight(1600, SPAN.halfWidth, 0), SPAN.height);
});

test('the bridge comes down to the shore without a step', () => {
  let last = courseHeight(STATION.spanFrom, 0, 0);
  for (let station = STATION.spanFrom; station < STATION.shoreFrom + 10; station += 1) {
    const height = courseHeight(station, 0, 0);
    assert.ok(Math.abs(height - last) < 0.075, `${station} ${height}`);
    last = height;
  }
  assert.equal(last, 0);
  assert.ok(deckHeight(STATION.rampTo - 1) < courseHeight(STATION.rampTo - 1, 0, 0));
});

test('a keyboard driver finishes a lap without falling in or getting stuck', async () => {
  for (const drifts of [false, true]) {
    const car = createCar(track), drive = await createCircuitDrive(track);
    const read = createKeyboardDriver(track, { reactionSeconds: 0.2, pace: 0.78, drifts, tapSeconds: 0.25, tapPastMetres: 0, random: () => 0.5 });
    try {
      drive.reset(car);
      let seconds = 0;
      while (car.distance < track.length && seconds < 100) {
        drive.step(car, read(car, 1 / 120), track, 1 / 120, 0);
        assert.ok(!drive.ride.rescued);
        seconds += 1 / 120;
      }
      assert.ok(seconds < 90, `lap took ${seconds}`);
    } finally {
      drive.dispose();
    }
  }
});
