import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { CRAFT_CALLS, createCraftCalls, forkSide, headedFor, passed, type CallPlace } from './craft-calls.ts';
import { createWays, GORE, overFork, SKY } from './sky-way.ts';

const at = (along: number, more: Partial<CallPlace> = {}): CallPlace => ({ way: 'sky', along, lateral: 0, craft: { kind: 'plane', spin: 0 }, ...more });

function calls(from: number, to: number, step: number): string[] {
  const caller = createCraftCalls(), said: string[] = [];
  for (let along = from; along <= to; along += step) {
    const call = caller.step(at(along));
    if (call) said.push(call.text);
  }
  return said;
}

test('every change of the craft is called once and in order, at any frame rate', () => {
  for (const step of [0.4, 1.6, 9]) assert.deepEqual(calls(SKY.nose, SKY.merges, step), ['Wings out', 'Over the bridge', 'Splashdown', 'Wheels down']);
});

test('a reset or a leap back along the course calls nothing', () => {
  const caller = createCraftCalls();
  assert.equal(caller.step(at(SKY.wheels + 100)), null);
  assert.equal(caller.step(at(SKY.leaps)), null);
  assert.equal(passed(SKY.leaps, SKY.merges), null);
  assert.equal(caller.step(at(SKY.leaps + 3000, { way: 'bridge' })), null);
});

test('a finished barrel roll is called, a broken one is not', () => {
  const caller = createCraftCalls(), along = SKY.leaps + 120, said: (string | undefined)[] = [];
  for (const spin of [0, 0.3, 0.8, 0.97, 0]) said.push(caller.step(at(along, { craft: { kind: 'plane', spin } }))?.text);
  assert.deepEqual(said.filter(Boolean), ['Barrel roll']);
  caller.step(at(along, { craft: { kind: 'plane', spin: -0.2 } }));
  assert.equal(caller.step(at(along)), null);
});

test('the fork is explained in the first lap only, with the side the car is on', () => {
  const before = SKY.parts - 160;
  assert.equal(forkSide(at(before, { way: 'bridge', lateral: 2 }), 1), 'left');
  assert.equal(forkSide(at(before, { way: 'bridge', lateral: -6.4 }), 1), 'right');
  assert.equal(forkSide(at(before, { way: 'bridge' }), 2), null);
  assert.equal(forkSide(at(SKY.parts + 20, { way: 'bridge', lateral: 8 }), 0), 'right');
  assert.equal(forkSide(at(SKY.parts + 20), 1), 'left');
  assert.equal(forkSide(at(SKY.nose + 20), 1), null);
});

test('the hint steps aside while the big sign over the road says the same, and is back before the ways part', () => {
  const shown = (along: number): boolean => forkSide(at(along, { way: 'bridge', lateral: 2 }), 1) !== null, { from, sign } = CRAFT_CALLS.fork;
  assert.ok(shown(from) && shown(sign[0] - 0.1) && !shown(sign[0]) && !shown(sign[1] - 0.1) && shown(sign[1]) && shown(SKY.parts));
  assert.ok(sign[0] - from > 100, 'long enough to read it first');
});

test('the tip about the roll shows in the first flight and never again', () => {
  const caller = createCraftCalls(), flying = at(SKY.leaps + 100);
  assert.equal(caller.tips(flying), true);
  assert.equal(caller.tips(at(SKY.leaps + 10)), false);
  caller.step(at(SKY.splashes - 1));
  caller.step(at(SKY.splashes + 1));
  assert.equal(caller.tips(flying), false);
});

test('the driver is headed for the bridge from the right lane on, and past the split by the way the car is on', () => {
  const { gore } = createWays(buildTrack(MIRAGE_COAST)), { lane } = CRAFT_CALLS.fork, opens = SKY.parts - GORE.early;
  assert.ok(overFork(opens) && gore(opens).at < lane && lane < gore(SKY.parts).at, `${gore(opens).at} ${lane} ${gore(SKY.parts).at}`);
  assert.deepEqual([0, lane + 0.1, lane - 0.1].map((lateral) => headedFor({ way: 'bridge', along: opens - 100, lateral })), ['left', 'left', 'right']);
  assert.equal(headedFor({ way: 'bridge', along: SKY.parts + 1, lateral: 0 }), 'right');
  assert.equal(headedFor({ way: 'sky', along: SKY.parts + 1, lateral: lane - 0.1 }), 'left');
});
