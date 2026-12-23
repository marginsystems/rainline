import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, type CarInput } from '../car.ts';
import { buildTrack, MIDNIGHT_LOOP } from '../track.ts';
import { profile, STRADA, type Garage } from './garage.ts';
import { createCircuitDrive } from './race.ts';

const STEP = 1 / 120, SPEEDS = [25, 35, 45, 58], DEGREE = Math.PI / 180;
const pad = { ...buildTrack(MIDNIGHT_LOOP), halfWidth: 1000, wallOffset: 1100 };

interface Turn {
  readonly tail: number;
  readonly last: number;
  readonly turned: number;
  readonly speed: number;
  readonly slid: boolean;
}

async function turn(speed: number, seconds: number, garage: Garage, pedals: (time: number) => Partial<CarInput>): Promise<Turn> {
  const car = createCar(pad), drive = await createCircuitDrive(pad, garage);
  Object.assign(car, { x: 0, z: 0, yaw: 0, vz: speed });
  drive.reset(car);
  let tail = 0, slid = false;
  try {
    for (let i = 0; i < seconds / STEP; i++) {
      drive.step(car, { ...IDLE_INPUT, steer: 1, throttle: 1, ...pedals(i * STEP) }, pad, STEP, 0);
      tail = Math.max(tail, Math.abs(car.slip));
      slid ||= car.drifting;
    }
  } finally {
    drive.dispose();
  }
  return { tail, last: Math.abs(car.slip), turned: Math.abs(car.yaw), speed: car.speed, slid };
}

const during = (from: number, to: number, pedals: Partial<CarInput>) => (time: number): Partial<CarInput> => time >= from && time < to ? pedals : {};

test('a tap on the brake in a bend tucks the nose in and keeps the tail in line', async () => {
  for (const speed of SPEEDS) {
    const tapped = await turn(speed, 1.7, STRADA, during(0.5, 0.7, { brake: 1 })), held = await turn(speed, 1.7, STRADA, () => ({}));
    assert.ok(!tapped.slid && tapped.tail < 9 * DEGREE, `${speed} m/s: ${tapped.tail / DEGREE}`);
    assert.ok(tapped.turned > held.turned && tapped.turned < held.turned * 1.25, `${speed} m/s: ${tapped.turned} ${held.turned}`);
    assert.ok(tapped.speed < held.speed);
  }
});

test('a longer brake brings the tail round slowly, and it settles by itself', async () => {
  for (const speed of SPEEDS) {
    const brake = during(0.5, 1.1, { brake: 1, throttle: 0 }), early = await turn(speed, 0.7, STRADA, brake), late = await turn(speed, 2.6, STRADA, brake);
    assert.ok(!late.slid && late.tail < 15 * DEGREE, `${speed} m/s: ${late.tail / DEGREE}`);
    assert.ok(early.tail < late.tail * 0.75);
    assert.ok(late.last < late.tail * 0.7);
  }
});

test('the handbrake throws the tail out, and the brake calms the slide', async () => {
  const pull = during(0.5, 0.75, { handbrake: true });
  for (const speed of SPEEDS) {
    const slide = await turn(speed, 1.4, STRADA, pull), calmed = await turn(speed, 1.4, STRADA, (time) => time < 0.9 ? pull(time) : { brake: 1, throttle: 0 });
    assert.ok(slide.slid && slide.last > 18 * DEGREE, `${speed} m/s: ${slide.last / DEGREE}`);
    assert.ok(calmed.last < slide.last * 0.85, `${speed} m/s: ${calmed.last / DEGREE} ${slide.last / DEGREE}`);
  }
});

test('the gas alone never starts a slide, from a standstill or in a long turn', async () => {
  for (const speed of [0, 8, 14, 20, ...SPEEDS]) {
    const { slid, tail } = await turn(speed, 8, STRADA, () => ({}));
    assert.ok(!slid && tail < 12 * DEGREE, `${speed} m/s: ${tail / DEGREE}`);
  }
});

test('the car holds a tighter line than Coastline’s and stops harder', async () => {
  for (const speed of SPEEDS) {
    const ours = await turn(speed, 1.2, STRADA, () => ({})), theirs = await turn(speed, 1.2, profile, () => ({}));
    assert.ok(ours.turned > theirs.turned * 1.15 && ours.tail < theirs.tail + 2 * DEGREE);
    const stop = { steer: 0, brake: 1, throttle: 0 };
    assert.ok((await turn(speed, 1, STRADA, () => stop)).speed < (await turn(speed, 1, profile, () => stop)).speed - 2);
  }
});

test('putting the car back on the road forgets the brake it was holding', async () => {
  const car = createCar(pad), drive = await createCircuitDrive(pad);
  Object.assign(car, { x: 0, z: 0, yaw: 0, vz: 45 });
  drive.reset(car);
  try {
    for (let i = 0; i < 60; i++) drive.step(car, { ...IDLE_INPUT, steer: 1, brake: 1 }, pad, STEP, 0);
    assert.ok(car.trail > 0.5);
    drive.reset(car);
    assert.equal(car.trail, 0);
  } finally {
    drive.dispose();
  }
});
