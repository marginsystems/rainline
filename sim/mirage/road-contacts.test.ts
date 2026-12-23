import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar } from '../car.ts';
import { createKeyboardDriver } from '../circuit-driver.ts';
import { createCircuitDrive } from '../coastline/race.ts';
import { mod } from '../math.ts';
import { buildTrack, sampleAt } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { createRivals } from './rivals.ts';
import { createRoadCalls } from './road-calls.ts';
import { RoadContacts } from './road-contacts.ts';
import { createRoadTraffic, isClosed } from './road-traffic.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, LIMIT = 110;

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

test('a keyboard driver finishes a lap among three rivals and two-way traffic', async () => {
  const car = createCar(track), drive = await createCircuitDrive(track), road = createRoadTraffic(track, seeded(3)), field = createRivals(track), calls = createRoadCalls();
  const read = createKeyboardDriver(track, { reactionSeconds: 0.2, pace: 0.78, drifts: false, tapSeconds: 0.25, tapPastMetres: 0, random: () => 0.5 });
  drive.reset(car);
  const traffic = road.fill(car.distance), contacts = new RoadContacts(() => ({ track, traffic, rivals: field, bodyY: drive.ride.bodyY }));
  field.reset(car.distance, car.speed);
  calls.reset(car.distance, field.rivals);
  assert.equal(calls.place, 4);
  const jumped = new Set<number>(), said: string[] = [];
  let seconds = 0, points = 0, hardest = 0, farthest = 0, near = 0;
  while (car.distance < track.length && seconds < LIMIT) {
    drive.step(car, read(car, STEP), track, STEP, 0, contacts);
    field.step(car, traffic, STEP);
    road.step(traffic, car.distance, car.lateral, STEP);
    const taken = contacts.take(), result = calls.step({ distance: car.distance, lateral: car.lateral, speed: car.speed, traffic, rivals: field.rivals, contacts: taken }, STEP);
    hardest = Math.max(hardest, taken.ram?.impact ?? 0, taken.bump?.closing ?? 0);
    points += result.points;
    if (result.call) said.push(result.call.text);
    seconds += STEP;
    for (const rival of field.rivals) {
      const station = mod(rival.distance, track.length);
      if (rival.airborne && station > 1408 && station < 1462) jumped.add(rival.seat);
      assert.ok(Number.isFinite(rival.height) && rival.height > -1, `rival ${rival.seat} at ${station} is ${rival.height} high`);
      farthest = Math.max(farthest, Math.abs(rival.distance - car.distance));
    }
    if (field.rivals.some((rival) => Math.abs(rival.distance - car.distance) < 60)) near += STEP;
    for (const vehicle of traffic.vehicles) if (!vehicle.hidden) assert.ok(!isClosed(vehicle.distance) || vehicle.flying, `traffic at ${vehicle.distance}`);
  }
  assert.ok(car.distance >= track.length, `stopped at ${car.distance} after ${seconds} s`);
  assert.equal(jumped.size, 3);
  assert.ok(near > seconds * 0.5, `a rival was close for ${near} of ${seconds} s`);
  assert.ok(farthest < 260, `a rival got ${farthest} m away`);
  assert.ok(sampleAt(track, car.trackIndex).s >= 0);
});
