import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAPTURE, driftLapInput, captureInput, captureModeOf } from './capture-mode.ts';

test('capture mode is off unless the page asks for it', () => {
  assert.equal(captureModeOf(''), null);
  assert.equal(captureModeOf('?capture=other'), null);
  assert.equal(captureModeOf('?capture=drift'), 'drift');
  assert.equal(captureModeOf('?capture=drive'), 'drive');
  assert.equal(captureModeOf('?capture=wreck'), 'wreck');
});

test('the scripted drive launches straight, then alternates handbrake slides', () => {
  assert.deepEqual(captureInput(1), { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false });
  const first = captureInput(CAPTURE.launchSeconds + 0.1);
  assert.ok(first.handbrake && first.steer === 1);
  const cycle = CAPTURE.flickSeconds + CAPTURE.slideSeconds + CAPTURE.restSeconds;
  const second = captureInput(CAPTURE.launchSeconds + cycle + 0.1);
  assert.ok(second.handbrake && second.steer === -1);
});

test('keyboard inputs link all six bends on wet asphalt without leaving the track', async () => {
  const { buildTrack, DUSK_CIRCUIT } = await import('../sim/track.ts');
  const { createCar } = await import('../sim/car.ts');
  const { createCircuitDrive } = await import('../sim/coastline/race.ts');
  const { createDriftScore, stepDriftScore, DRIFT_SCORE } = await import('../sim/drift-score.ts');
  const track = buildTrack(DUSK_CIRCUIT);
  const car = createCar(track);
  const drive = await createCircuitDrive(track);
  const score = createDriftScore();
  const dt = 1 / 120;
  const banks: number[] = [];
  const bends: number[] = [];
  let uninterrupted = 0, best = 0;
  try {
    drive.reset(car);
    for (let i = 0; i < 35 / dt; i++) {
      const input = driftLapInput(car.distance, car.speed, track.length);
      drive.step(car, input, track, dt, 1);
      assert.ok(!car.wallContact && drive.ride.grounded && Math.abs(car.lateral) < track.halfWidth, 'lost the line at ' + car.distance);
      const event = stepDriftScore(score, { slip: car.slip, speed: car.speed, onRoad: car.onRoad, impact: car.impact }, dt);
      if (event?.kind === 'bank') banks.push(event.points);
      if (Math.abs(car.slip) > DRIFT_SCORE.minSlip && car.speed > DRIFT_SCORE.minSpeed) {
        if (uninterrupted === 0) bends.push(Math.sign(car.slip));
        uninterrupted += dt;
        best = Math.max(best, uninterrupted);
      } else uninterrupted = 0;
    }
    assert.ok(car.distance >= track.length);
    assert.ok(car.speed < 0.5);
    assert.ok(best > 5);
    assert.deepEqual(bends, [1, -1, 1, 1, -1, 1]);
    assert.equal(banks.length, 2);
    assert.ok(banks.every(points => points > 3000));
  } finally {
    drive.dispose();
  }
});
