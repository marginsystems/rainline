import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRandom } from '../src/world/random.ts';
import { createCar } from './car.ts';
import { createKeyboardDriver } from './circuit-driver.ts';
import { createCircuitDrive } from './coastline/race.ts';
import { buildTrack, driftEntries, MIDNIGHT_LOOP } from './track.ts';

const LAPS = {
  drivers: 5, minClean: 4, step: 1 / 120, limitSeconds: 90, contactImpact: 1.5,
  reaction: [0.15, 0.1], pace: [0.62, 0.2], tap: [0.2, 0.1], tapPast: [-4, 6],
  minAverageKmh: 140, minTopKmh: 200, driftGainSeconds: 3, driftBends: 3, slideSlip: 0.25, minSlideSeconds: 4,
} as const;

const track = buildTrack(MIDNIGHT_LOOP);

async function lapTimes(drifts: boolean): Promise<{ seconds: number[]; slides: number[]; topKmh: number }> {
  const drive = await createCircuitDrive(track);
  const seconds: number[] = [], slides: number[] = [];
  let topKmh = 0;
  try {
    for (let seed = 1; seed <= LAPS.drivers; seed++) {
      const random = seededRandom(seed), car = createCar(track);
      const pick = ([from, spread]: readonly [number, number]): number => from + random() * spread;
      const read = createKeyboardDriver(track, {
        reactionSeconds: pick(LAPS.reaction), pace: pick(LAPS.pace), drifts, tapSeconds: pick(LAPS.tap), tapPastMetres: pick(LAPS.tapPast), random,
      });
      drive.reset(car);
      let time = 0, sliding = 0;
      let clean = true;
      while (clean && time < LAPS.limitSeconds && car.distance < track.length) {
        drive.step(car, read(car, LAPS.step), track, LAPS.step, 0);
        time += LAPS.step;
        if (Math.abs(car.slip) > LAPS.slideSlip) sliding += LAPS.step;
        topKmh = Math.max(topKmh, car.speed * 3.6);
        clean = car.impact < LAPS.contactImpact;
      }
      if (!clean || car.distance < track.length) continue;
      seconds.push(time);
      slides.push(sliding);
    }
  } finally {
    drive.dispose();
  }
  return { seconds, slides, topKmh };
}

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

test('drivers with human reactions lap fast and clean, and holding a slide through the drift bends is quicker', async () => {
  const grip = await lapTimes(false), drift = await lapTimes(true);
  assert.ok(grip.seconds.length >= LAPS.minClean && drift.seconds.length >= LAPS.minClean);
  assert.ok(track.length / mean(grip.seconds) * 3.6 > LAPS.minAverageKmh);
  assert.ok(grip.topKmh > LAPS.minTopKmh);
  assert.ok(mean(grip.seconds) - mean(drift.seconds) > LAPS.driftGainSeconds);
  assert.ok(drift.slides.every((held) => held > LAPS.minSlideSeconds));
});

test('the loop has three marked drift bends', () => {
  assert.equal(driftEntries(track).length, LAPS.driftBends);
});
