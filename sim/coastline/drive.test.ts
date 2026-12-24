import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, type CarInput } from '../car.ts';
import { buildTrack, MIDNIGHT_LOOP } from '../track.ts';
import { createCircuitDrive } from './race.ts';

const SLIDE = { speed: 34, turnIn: 0.12, handbrake: 0.5, hold: 0.45, step: 1 / 120, deep: 0.35, settle: 6 } as const;

test('in a deep slide the front wheels steer against it instead of into the bend', async () => {
  const track = { ...buildTrack(MIDNIGHT_LOOP), halfWidth: 1000, wallOffset: 1100 }, car = createCar(track), drive = await createCircuitDrive(track), deep: number[] = [];
  const go = (seconds: number, input: Partial<CarInput>): void => {
    for (let i = 0; i < Math.round(seconds / SLIDE.step); i++) {
      drive.step(car, { ...IDLE_INPUT, throttle: 1, ...input }, track, SLIDE.step, 0);
      if (car.slip > SLIDE.deep) deep.push(car.wheelAngle);
    }
  };
  try {
    Object.assign(car, { x: 0, z: 0, yaw: 0, vx: 0, vz: SLIDE.speed });
    drive.reset(car);
    go(SLIDE.turnIn, { steer: -1 });
    assert.ok(car.wheelAngle < -0.15, `it begins with a turn into the bend: ${car.wheelAngle}`);
    go(SLIDE.handbrake, { steer: -1, handbrake: true });
    go(SLIDE.hold, { steer: -1 });
    assert.ok(deep.length > 3 * SLIDE.settle && Math.min(...deep.slice(SLIDE.settle)) > 0.05, `${deep.length} ${Math.min(...deep.slice(SLIDE.settle))}`);
  } finally {
    drive.dispose();
  }
});
