import assert from 'node:assert/strict';
import { test } from 'node:test';
import { facadeCharacter, glazedShare, windowPlan, windowSurround, WINDOW_PLAN, WINDOW_REVEAL } from './town-window-plan.ts';

const seeds = Array.from({ length: 40 }, (_, i) => (i * 0.6180339887) % 1);
const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

test('office towers keep full curtain glazing on the front', () => {
  for (const seed of seeds) assert.equal(glazedShare(windowPlan('curtain', 'front', 5, 8, seed), 5, 8), 1);
});

test('punched fronts leave a blank pier in every run of three bays', () => {
  for (const seed of seeds) {
    const plan = windowPlan('punched', 'front', 5, 12, seed);
    for (let floor = 1; floor < 5; floor++) {
      for (let start = 0; start + WINDOW_PLAN.pierEvery <= 12; start++) {
        const run = Array.from({ length: WINDOW_PLAN.pierEvery }, (_, i) => plan(floor, start + i));
        assert.ok(run.some((open) => !open), `floor ${floor} bays ${start}+ are all glazed`);
      }
    }
  }
});

test('side and rear walls carry far fewer windows than fronts', () => {
  for (const character of ['punched', 'shopfront', 'curtain'] as const) {
    const front = average(seeds.map((seed) => glazedShare(windowPlan(character, 'front', 4, 8, seed), 4, 8)));
    const side = average(seeds.map((seed) => glazedShare(windowPlan(character, 'side', 4, 8, seed), 4, 8)));
    const rear = average(seeds.map((seed) => glazedShare(windowPlan(character, 'rear', 4, 8, seed), 4, 8)));
    assert.ok(side < front * 0.8, `${character} side ${side} vs front ${front}`);
    assert.ok(rear < front * 0.8, `${character} rear ${rear} vs front ${front}`);
  }
});

test('some side walls are left blank apart from a stair column', () => {
  const blankish = seeds.filter((seed) => glazedShare(windowPlan('punched', 'side', 5, 8, seed), 5, 8) <= 1 / 8);
  assert.ok(blankish.length > 0);
});

test('plans are repeatable for the same seed', () => {
  const a = windowPlan('shopfront', 'front', 3, 9, 0.42), b = windowPlan('shopfront', 'front', 3, 9, 0.42);
  for (let floor = 0; floor < 3; floor++) for (let column = 0; column < 9; column++) assert.equal(a(floor, column), b(floor, column));
});

test('offices split between punched and curtain facades, towers stay curtain', () => {
  const offices = seeds.map((tone) => facadeCharacter('office', tone));
  assert.ok(offices.includes('punched') && offices.includes('curtain'));
  assert.ok(seeds.every((tone) => facadeCharacter('tower', tone) === 'curtain'));
});

test('punched, shop and house windows sit back behind a surround', () => {
  for (const character of ['punched', 'shopfront', 'house', 'plain'] as const) {
    const pieces = windowSurround(character, 1.6, 1.9);
    assert.equal(pieces.length, 3);
    for (const piece of pieces) assert.ok(piece.outset + piece.size[2] / 2 > WINDOW_REVEAL.paneFace + 0.08, `${character} surround is not proud of the glass`);
    const [left, right] = pieces;
    assert.ok(left && right);
    assert.ok(right.u - left.u - (left.size[0] + right.size[0]) / 2 >= 1.6 - 1e-9, `${character} surround covers the glass`);
  }
});

test('curtain walls stay flush with no surround', () => {
  assert.deepEqual(windowSurround('curtain', 2, 2), []);
});
