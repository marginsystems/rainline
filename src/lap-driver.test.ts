import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureHunts, capturePace, chooseLane, HUNT, LAP, preyOf, threatOn, WEAVE, withHands, type Other } from './lap-driver.ts';

const car = { distance: 100, speed: 50, lateral: WEAVE.home };
const van: Other = { distance: 160, lateral: WEAVE.home, speed: 20, halfWidth: 1, halfLength: 2.6 };

test('the lap driver moves out for a slower car and stays home on an empty road', () => {
  assert.equal(chooseLane(car, WEAVE.home, WEAVE.home, WEAVE.reach, []), WEAVE.home);
  const lane = chooseLane(car, WEAVE.home, WEAVE.home, WEAVE.reach, [van]);
  assert.notEqual(lane, WEAVE.home);
  assert.equal(threatOn(car, lane, [van]), null);
});

test('a car that pulls away or sits behind is no threat, and an oncoming one counts from further away', () => {
  assert.equal(threatOn(car, WEAVE.home, [{ ...van, speed: 60 }]), null);
  assert.equal(threatOn(car, WEAVE.home, [{ ...van, distance: 60 }]), null);
  const far = { ...van, distance: 280 };
  assert.equal(threatOn(car, WEAVE.home, [far]), null);
  assert.ok(threatOn(car, WEAVE.home, [{ ...far, speed: -20 }]));
});

test('a hunting driver goes for the nearest car ahead or beside it, never one that comes the other way', () => {
  const beside = { ...van, distance: 98, speed: 48 }, near = { ...van, distance: 130, speed: 45 }, oncoming = { ...van, distance: 110, speed: -20 };
  assert.equal(preyOf(car, [van, near, oncoming]), near);
  assert.equal(preyOf(car, [near, beside]), beside);
  assert.equal(preyOf(car, [{ ...van, distance: 100 + HUNT.ahead + 1 }, { ...van, distance: 100 - HUNT.behind - 1 }]), null);
  assert.ok(captureHunts('?capture=lap&hunt=1') && !captureHunts('?capture=lap'));
});

test('a filmed lap goes at its own pace unless the page asks', () => {
  assert.equal(capturePace(''), LAP.pace);
  assert.equal(capturePace('?pace=0.7'), 0.7);
  assert.equal(capturePace('?pace=90'), LAP.fastestPace);
});

test('held keys take over from the lap driver one control at a time', () => {
  const driven = { throttle: 1, brake: 0, steer: 1, handbrake: false, boost: false }, idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
  assert.deepEqual(withHands(driven, idle), driven);
  assert.deepEqual(withHands(driven, { ...idle, steer: -1, handbrake: true }), { ...driven, steer: -1, handbrake: true });
  assert.deepEqual(withHands(driven, { ...idle, brake: 1 }), { ...driven, throttle: 0, brake: 1 });
  assert.equal(withHands(driven, { ...idle, boost: true }).boost, true);
});
