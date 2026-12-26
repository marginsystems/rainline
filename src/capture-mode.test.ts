import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar } from '../sim/car.ts';
import { createCircuitDrive } from '../sim/coastline/race.ts';
import { buildTrack, driftEntries, MIDNIGHT_LOOP } from '../sim/track.ts';
import { askedLaps, CAPTURE, captureCounts, captureEndMetres, captureInput, captureLead, captureModeOf, captureStartKmh, createDriftLap, raceLaps, roadCast, stagedHit, startAlong, startsOnGrid, startWhereAsked } from './capture-mode.ts';

const REPLAY = { limitSeconds: 110, restSpeed: 0.5 } as const;

test('capture mode is off unless the page asks for it', () => {
  assert.equal(captureModeOf(''), null);
  assert.equal(captureModeOf('?capture=other'), null);
  assert.equal(captureModeOf('?capture=drift'), 'drift');
  assert.equal(captureModeOf('?capture=drive'), 'drive');
  assert.equal(captureModeOf('?capture=wreck'), 'wreck');
  assert.equal(captureModeOf('?capture=lap'), 'lap');
});

test('the address turns rivals and traffic on or off for filming, one at a time or together', () => {
  assert.deepEqual(roadCast('?capture=cruise', false), { traffic: false, rivals: false });
  assert.deepEqual(roadCast('', true), { traffic: true, rivals: true });
  assert.deepEqual(roadCast('?race=1', false), { traffic: true, rivals: true });
  assert.deepEqual(roadCast('?race=0', true), { traffic: false, rivals: false });
  assert.deepEqual(roadCast('?race=1&traffic=0', false), { traffic: false, rivals: true });
  assert.deepEqual(roadCast('?traffic=1', false), { traffic: true, rivals: false });
});

test('a filmed run never ends by itself, a race has its laps, and the address can shorten either', () => {
  assert.equal(raceLaps('', 3), 3);
  assert.equal(raceLaps('?capture=lap&at=2400', 3), null);
  assert.equal(raceLaps('?capture=drive&laps=1', 3), 1);
  assert.equal(raceLaps('?laps=2', 3), 2);
  for (const odd of ['0', '-2', 'many', 'Infinity', '']) assert.equal(askedLaps(`?laps=${odd}`), null);
  assert.deepEqual(roadCast('?capture=drive&laps=1', false), { traffic: true, rivals: true });
  assert.deepEqual(roadCast('?capture=drive&laps=1&traffic=0', false), { traffic: false, rivals: true });
});

test('a run that is to finish starts on its first lap, with room for the rivals before the line', () => {
  const track = buildTrack(MIDNIGHT_LOOP), car = createCar(track);
  startAlong(car, track, 400, '?capture=lap');
  assert.ok(Math.abs(car.distance - (400 - track.length)) < 1);
  startAlong(car, track, 400, '?capture=lap&laps=1');
  assert.ok(Math.abs(car.distance - 400) < 1);
  startAlong(car, track, track.length + 50, '?laps=1');
  assert.ok(car.distance < track.length - 25 && car.distance > track.length - 35);
});

test('the address stages one hit on a rival, once or again and again', () => {
  assert.equal(stagedHit('?capture=lap'), null);
  assert.equal(stagedHit('?capture=lap&hit=explosion'), null);
  assert.deepEqual(stagedHit('?capture=lap&hit=quarter'), { kind: 'quarter', seat: 0, after: CAPTURE.hitAfterSeconds, every: 0 });
  assert.deepEqual(stagedHit('?capture=lap&hit=nose&hitat=3&hitevery=9&hitseat=2'), { kind: 'nose', seat: 2, after: 3, every: 9 });
});

test('the scripted drive launches straight, then alternates handbrake slides', () => {
  assert.deepEqual(captureInput(1), { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false });
  const first = captureInput(CAPTURE.launchSeconds + 0.1);
  assert.ok(first.handbrake && first.steer === 1);
  const cycle = CAPTURE.flickSeconds + CAPTURE.slideSeconds + CAPTURE.restSeconds;
  const second = captureInput(CAPTURE.launchSeconds + cycle + 0.1);
  assert.ok(second.handbrake && second.steer === -1);
});

test('the replay drives one clean lap, tucks into every drift bend and stops past the line', async () => {
  const track = buildTrack(MIDNIGHT_LOOP), car = createCar(track), drive = await createCircuitDrive(track);
  const read = createDriftLap(track), dt = 1 / 120;
  let taps = 0, held = false, seconds = 0;
  try {
    drive.reset(car);
    while (seconds < REPLAY.limitSeconds && (car.distance < track.length || car.speed > REPLAY.restSpeed)) {
      const input = read(car, dt);
      if (input.handbrake && !held) taps++;
      held = input.handbrake;
      drive.step(car, input, track, dt, 0);
      seconds += dt;
      assert.ok(!car.wallContact && drive.ride.grounded, 'lost the line at ' + car.distance);
    }
    assert.ok(car.distance >= track.length);
    assert.ok(car.speed <= REPLAY.restSpeed);
    assert.equal(taps, driftEntries(track).length);
  } finally {
    drive.dispose();
  }
});

test('a capture can start at speed and stop after a set distance', () => {
  assert.equal(captureStartKmh('?kmh=180'), 180);
  assert.equal(captureStartKmh('?kmh=9000'), CAPTURE.maxStartKmh);
  assert.equal(captureStartKmh('?kmh=fast'), 0);
  assert.deepEqual(['?capture=lap&count=1', '?capture=lap', '?count=1', '?capture=lap&count=0'].map(captureCounts), [true, false, false, false]);
  assert.equal(captureEndMetres('?for=120'), 120);
  assert.equal(captureEndMetres(''), null);
  assert.equal(captureEndMetres('?for=-4'), null);
});

test('a player only starts further along when the page asks for a short race as well', () => {
  const track = buildTrack(MIDNIGHT_LOOP), startedAt = (search: string): number => {
    const car = createCar(track);
    startWhereAsked(car, track, search);
    return car.distance;
  };
  const grid = createCar(track).distance;
  assert.equal(startedAt(''), grid);
  assert.equal(startedAt('?at=400'), grid);
  assert.equal(startedAt('?laps=1'), grid);
  assert.equal(startedAt('?laps=1&at=400&capture=lap'), grid);
  assert.ok(Math.abs(startedAt('?laps=1&at=400') - 400) < 1);
});

test('only a film can start in front of the other cars', () => {
  assert.deepEqual(['?capture=lap&lead=32', '?lead=32', '?capture=lap&lead=-4', '?capture=lap&lead=far', '?capture=lap'].map(captureLead), [32, 0, 0, 0, 0]);
});

test('a run that starts further along the road is not a full lap', () => {
  assert.deepEqual(['', '?laps=1', '?at=0', '?laps=1&at=400', '?race=0&laps=1&at=5'].map(startsOnGrid), [true, true, true, false, false]);
});
