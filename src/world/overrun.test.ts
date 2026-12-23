import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOverrun, OVERRUN, type Backfire } from './overrun.ts';

const STEP = 1 / 120;

interface Drive {
  readonly seconds: number;
  readonly throttle: number | ((at: number) => number);
  readonly rpm?: number;
  readonly speed?: number;
  readonly gear?: number;
}

function drive(parts: readonly Drive[], roll: number): { shot: Backfire; at: number }[] {
  const overrun = createOverrun(() => roll), shots: { shot: Backfire; at: number }[] = [];
  let at = 0;
  for (const { seconds, throttle, rpm = 0.85, speed = 40, gear = 4 } of parts) {
    for (let spent = 0; spent < seconds; spent += STEP) {
      at += STEP;
      const shot = overrun.step(gear, typeof throttle === 'number' ? throttle : throttle(at), rpm, speed, STEP);
      if (shot) shots.push({ shot, at });
    }
  }
  return shots;
}

test('a lift after a pull fires once, or twice with a short pause', () => {
  const pull = [{ seconds: 1.5, throttle: 1 }, { seconds: 1, throttle: 0 }] as const;
  assert.deepEqual(drive(pull, 0.99).map(({ shot }) => shot), ['lift']);
  const twice = drive(pull, 0.1);
  assert.deepEqual(twice.map(({ shot }) => shot), ['lift', 'again']);
  const gap = (twice[1]?.at ?? 0) - (twice[0]?.at ?? 0);
  assert.ok(gap >= OVERRUN.again[0] - STEP && gap <= OVERRUN.again[1] + STEP * 2);
});

test('feathering the pedal never keeps the pipes popping', () => {
  const tapped = drive([{ seconds: 6, throttle: (at) => (Math.floor(at * 15) % 2 === 0 ? 1 : 0) }], 0.99);
  assert.equal(tapped.length, 0);
  const pumped = drive([{ seconds: 9, throttle: (at) => (at % 1 < 0.6 ? 1 : 0) }], 0.99);
  assert.ok(pumped.length >= 3 && pumped.length <= 9 / OVERRUN.rest.lift);
});

test('a slow car, low revs and a pedal pressed again stay quiet', () => {
  assert.equal(drive([{ seconds: 1.5, throttle: 1, speed: 10 }, { seconds: 1, throttle: 0, speed: 10 }], 0.1).length, 0);
  assert.equal(drive([{ seconds: 1.5, throttle: 1, rpm: 0.6 }, { seconds: 1, throttle: 0, rpm: 0.6 }], 0.1).length, 0);
  assert.deepEqual(drive([{ seconds: 1.5, throttle: 1 }, { seconds: 0.05, throttle: 0 }, { seconds: 0.4, throttle: 1 }], 0.1).map(({ shot }) => shot), ['lift']);
});

test('an upshift at full throttle cracks once and the first gear read does not count', () => {
  assert.deepEqual(drive([{ seconds: 0.5, throttle: 1, gear: 3 }, { seconds: 0.5, throttle: 1, gear: 4 }], 0.99).map(({ shot }) => shot), ['shift']);
  assert.equal(drive([{ seconds: 0.5, throttle: 0.3, gear: 3 }, { seconds: 0.2, throttle: 0.3, gear: 4 }], 0.99).length, 0);
  assert.equal(drive([{ seconds: 0.5, throttle: 1, gear: 5 }], 0.99).length, 0);
});
