import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exhaustOutput, tyreSmokeDemand, VAPOUR } from './vehicle-vapour.ts';

const coasting = { onRoad: true, drifting: false, speed: 20, slip: 0, wheelSpin: 0 };
const drifting = { ...coasting, drifting: true, slip: 0.55 };

test('drift, locked rear tyres and a standing burnout produce smoke while ordinary grip does not', () => {
  assert.equal(tyreSmokeDemand(coasting, false, 0), 0);
  assert.equal(tyreSmokeDemand(drifting, false, 0), 1);
  assert.equal(tyreSmokeDemand({ ...drifting, slip: -drifting.slip }, false, 0), 1);
  assert.equal(tyreSmokeDemand({ ...coasting, speed: 0, wheelSpin: 1 }, false, 0), 1);
  assert.equal(tyreSmokeDemand({ ...coasting, speed: 0 }, true, 0), 0);
  assert.equal(tyreSmokeDemand(coasting, true, 0), VAPOUR.lockShare);
});

test('wet asphalt reduces the rubber plume and an off-road slide produces no rubber smoke', () => {
  const dry = tyreSmokeDemand(drifting, false, 0);
  const wet = tyreSmokeDemand(drifting, false, 1);
  assert.ok(Math.abs(wet - dry * VAPOUR.wetSmokeShare) <= Number.EPSILON);
  assert.equal(tyreSmokeDemand({ ...drifting, onRoad: false, wheelSpin: 1 }, true, 0), 0);
});

test('tailpipe vapour is faint at idle, responds to load and pulses, fades at speed and yields to boost', () => {
  const idle = exhaustOutput(0, 0, false, 1, 0);
  const load = exhaustOutput(1, 0, false, 1, 0);
  const betweenPulses = exhaustOutput(1, 0, false, VAPOUR.exhaustPulseBaseline, 0);
  const moving = exhaustOutput(1, 55, false, 1, 0);
  const wet = exhaustOutput(0, 0, false, 1, 1);
  assert.ok(idle.rate > 0 && idle.alpha > 0 && idle.alpha < 0.1);
  assert.ok(load.rate > idle.rate && betweenPulses.rate < load.rate);
  assert.ok(moving.rate < load.rate && moving.alpha < idle.alpha);
  assert.ok(wet.alpha > idle.alpha);
  assert.deepEqual(exhaustOutput(1, 40, true, 1, 1), { rate: 0, alpha: 0 });
});
