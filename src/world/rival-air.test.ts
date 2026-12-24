import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, STATION } from '../../sim/mirage/course.ts';
import { createRivals } from '../../sim/mirage/rivals.ts';
import { buildTrack } from '../../sim/track.ts';
import { createRivalAir, RIVAL_AIR, rollOf } from './rival-air.ts';
import { groundPitch, groundUnder } from './traffic-view.ts';

const DEGREE = Math.PI / 180, FRAME = 1 / 60, STEPS = 2;
const LIMITS = { perFrame: 0.45 * DEGREE, touchRoll: 0.8 * DEGREE, touchNose: 1.6 * DEGREE, up: 6 * DEGREE, down: 2 * DEGREE, roll: [2 * DEGREE, 5 * DEGREE], rest: 0.05 * DEGREE } as const;

interface Shown {
  readonly nose: number;
  readonly roll: number;
  readonly road: number;
  readonly airborne: boolean;
}

function flights(pace: number): readonly (readonly Shown[])[] {
  const track = buildTrack(MIRAGE_COAST), field = createRivals(track), from = STATION.rampFrom - 100, rider = { distance: from, lateral: 0, speed: pace }, airs = field.rivals.map((_, seat) => createRivalAir(seat)), shown: Shown[][] = field.rivals.map(() => []);
  field.reset(from, pace);
  while (rider.distance < STATION.spanTo) {
    for (let step = 0; step < STEPS; step++) {
      rider.distance += pace * FRAME / STEPS;
      field.step(rider, null, FRAME / STEPS);
    }
    field.rivals.forEach(({ airborne, climb, speed, pitch, height, distance, lateral }, seat) => {
      const air = airs[seat], slope = groundPitch(track, distance, lateral, 1);
      air?.step({ airborne, climb, speed, pitch, height, ground: groundUnder(track, distance, lateral), slope }, FRAME);
      shown[seat]?.push({ nose: -pitch - (air?.pitch ?? 0), roll: air?.roll ?? 0, road: -slope, airborne });
    });
  }
  return shown;
}

test('every rival goes up nose first, comes down nose first, rolls to its own side and lands along the road', () => {
  for (const pace of [55, 65]) {
    const signs: number[] = [];
    for (const [seat, frames] of flights(pace).entries()) {
      const flight = frames.filter(({ airborne }) => airborne), half = Math.floor(flight.length / 2), rolls = flight.map(({ roll }) => roll), peak = rolls.reduce((most, roll) => (Math.abs(roll) > Math.abs(most) ? roll : most), 0), label = `${pace}: rival ${seat}`;
      assert.ok(flight.length > 40, label);
      assert.ok(Math.max(...flight.slice(0, half).map(({ nose }) => nose)) > LIMITS.up && Math.min(...flight.slice(half).map(({ nose }) => nose)) < -LIMITS.down, label);
      assert.ok(Math.abs(peak) > LIMITS.roll[0] && Math.abs(peak) < LIMITS.roll[1], `${label}: ${peak}`);
      const touch = frames[frames.findLastIndex(({ airborne }) => airborne) + 1], rest = frames[frames.length - 1];
      assert.ok(touch && Math.abs(touch.roll) < LIMITS.touchRoll && Math.abs(touch.nose - touch.road) < LIMITS.touchNose, `${label}: ${touch?.roll} ${touch?.nose} ${touch?.road}`);
      assert.ok(rest && Math.abs(rest.roll) < LIMITS.rest, label);
      signs.push(Math.sign(peak));
      const start = frames.findIndex(({ airborne }) => airborne);
      for (let at = start; at < frames.length; at++) {
        const [now, before] = [frames[at], frames[at - 1]];
        if (now && before) assert.ok(Math.abs(now.nose - before.nose) < LIMITS.perFrame && Math.abs(now.roll - before.roll) < LIMITS.perFrame, `${label}, frame ${at}: ${now.nose - before.nose} ${now.roll - before.roll}`);
      }
    }
    assert.equal(new Set(signs).size, 2, `${pace}: ${signs}`);
  }
});

test('two cars side by side and two jumps of one car never roll alike', () => {
  for (let seat = 0; seat < 3; seat++) {
    for (let jump = 0; jump < 6; jump++) {
      const roll = rollOf(seat, jump);
      assert.ok(Math.abs(roll) >= RIVAL_AIR.roll[0] && Math.abs(roll) <= RIVAL_AIR.roll[1]);
      assert.ok(roll * rollOf(seat + 1, jump) < 0 && roll * rollOf(seat, jump + 1) < 0, `${seat} ${jump}`);
    }
  }
});

test('on the road the posture is nothing, and a car that is put back starts level', () => {
  const air = createRivalAir(1), flying = { airborne: true, climb: 8, speed: 60, pitch: -0.1, height: 3, ground: 0, slope: 0 };
  air.step({ airborne: false, climb: 0, speed: 60, pitch: -0.1, height: 0, ground: 0, slope: 0 }, FRAME);
  assert.deepEqual([air.pitch, air.roll].map(Math.abs), [0, 0]);
  for (let i = 0; i < 10; i++) air.step(flying, FRAME);
  assert.ok(Math.abs(air.roll) > DEGREE);
  air.reset();
  assert.deepEqual([air.pitch, air.roll], [0, 0]);
});
