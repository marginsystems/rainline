import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar } from '../car.ts';
import { createKeyboardDriver } from '../circuit-driver.ts';
import { createCircuitDrive } from '../coastline/race.ts';
import { buildTrack, minimumRadius } from '../track.ts';
import { courseHeight, MIRAGE_COAST, STATION, VOID } from './course.ts';

const track = buildTrack(MIRAGE_COAST);

test('the course is one short closed lap with room to drift', () => {
  assert.ok(track.length > 2500 && track.length < 2700);
  assert.ok(minimumRadius(track) > 110);
  const first = track.samples[0], last = track.samples[track.samples.length - 1];
  assert.ok(first && last && Math.hypot(first.x - last.x, first.z - last.z) < 2);
});

test('the road is flat everywhere except the crests, the ramp and the train', () => {
  for (const station of [0, 30, 300, 640, 1200, 2000, 2500]) assert.equal(courseHeight(station, 0, 0), 0);
  assert.ok(courseHeight(STATION.crests[0] + 12, 0, 0) > 0.5);
  assert.ok(courseHeight(STATION.rampTo - 1, 0, 0) > 2.5);
  assert.equal(courseHeight(STATION.rampTo - 1, 9, 0), 0);
  assert.equal(courseHeight(STATION.rampTo + 10, 0, 0), VOID);
  assert.ok(courseHeight(1600, 0, 0) > 4);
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
