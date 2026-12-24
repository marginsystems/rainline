import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLinks, LINKS } from './links.ts';

function program(polls: number) {
  const state = { asked: 0, read: 0 };
  return { state, isReady: () => ++state.asked > polls, getUniforms: () => { state.read++; return {}; } };
}

test('waiting covers every program there is, also those another batch asked for, and none that comes later', async () => {
  const all = [program(2), program(5)], waits: number[] = [], links = createLinks(() => all, (ms) => { waits.push(ms); return Promise.resolve(); }, () => 0);
  const ready = links.linked(), later = program(Number.POSITIVE_INFINITY);
  all.push(later);
  await ready;
  assert.ok(all.every((each) => each === later || each.isReady()));
  assert.deepEqual([later.state.asked, new Set(waits)], [0, new Set([LINKS.pollMs])]);
});

test('a program that never links does not hold the game back for ever', async () => {
  let clock = 0;
  await createLinks(() => [program(Number.POSITIVE_INFINITY)], (ms) => { clock += ms; return Promise.resolve(); }, () => clock).linked();
  assert.equal(clock, LINKS.longestMs);
});

test('a linked program is read once, before it draws, and one still linking is left alone', () => {
  const quick = program(0), slow = program(1), links = createLinks(() => [quick, slow, {}]);
  links.read();
  assert.deepEqual([quick.state.read, slow.state.read], [1, 0]);
  links.read();
  assert.deepEqual([quick.state.read, slow.state.read], [1, 1]);
  assert.doesNotThrow(() => { createLinks(() => null).read(); });
});
