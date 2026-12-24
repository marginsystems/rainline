import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRaceEnd, RACE, type RaceEnd, type Runner } from './race-end.ts';

const DT = 1 / 120, METRES = 3000, ME = RACE.player;
const at = (seat: number, distance: number, speed = 50, returns = 0): Runner => ({ seat, distance, speed, returns });
const order = (end: RaceEnd): readonly number[] => end.standings().map(({ seat }) => seat);
const near = (value: number | undefined, wanted: number, slack = 1e-6): void => assert.ok(value !== undefined && Math.abs(value - wanted) < slack, `${value} is not ${wanted}`);

function drive(end: RaceEnd, from: readonly Runner[], seconds: number): number | null {
  let done: number | null = null;
  for (let i = 1; i <= Math.round(seconds / DT); i++) if (end.step(from.map((runner) => ({ ...runner, distance: runner.distance + runner.speed * i * DT })), DT)) done = i * DT;
  return done;
}

test('the race ends when the player crosses the last line and at no line before it', () => {
  const end = createRaceEnd(METRES);
  for (const lap of [1, 2]) assert.equal(end.step([at(ME, lap * METRES / 3 + 1)], DT), false);
  assert.equal(end.step([at(ME, METRES - 0.1, 24)], DT), false);
  assert.equal(end.step([at(ME, METRES + 0.1, 24)], DT), true);
  assert.equal(end.step([at(ME, METRES + 0.3, 24)], DT), false);
});

test('the time is taken on the line itself and not at the end of the step', () => {
  const end = createRaceEnd(METRES);
  end.step([at(ME, METRES - 0.1, 48)], DT);
  end.step([at(ME, METRES + 0.3, 48)], DT);
  near(end.standings()[0]?.seconds, DT + DT * 0.25);
});

test('of two cars that cross in the same step the one that reached the line first wins', () => {
  const end = createRaceEnd(METRES);
  end.step([at(ME, METRES - 0.05, 30), at(0, METRES - 0.3, 90)], DT);
  end.step([at(ME, METRES + 0.2, 30), at(0, METRES + 0.45, 90)], DT);
  assert.deepEqual(order(end), [ME, 0]);
  assert.ok((end.standings()[1]?.gap ?? 0) > 0);
});

test('a dead heat goes to the player', () => {
  const end = createRaceEnd(METRES);
  end.step([at(1, METRES - 0.2), at(0, METRES - 0.2), at(ME, METRES - 0.2)], DT);
  end.step([at(1, METRES + 0.2), at(0, METRES + 0.2), at(ME, METRES + 0.2)], DT);
  assert.deepEqual(order(end), [ME, 0, 1]);
  assert.ok(end.standings().every(({ gap, crossed }) => gap === 0 && crossed));
});

test('rivals that are over the line first push the player down to fourth', () => {
  const end = createRaceEnd(METRES), done = drive(end, [at(ME, METRES - 100, 50), at(0, METRES - 60, 50), at(1, METRES - 40, 50), at(2, METRES - 80, 50)], 3);
  near(done ?? 0, 2, DT * 1.5);
  assert.deepEqual(order(end), [1, 0, 2, ME]);
  assert.deepEqual(end.standings().map(({ place }) => place), [1, 2, 3, 4]);
  end.standings().forEach(({ gap }, i) => near(gap, [0, 0.4, 0.8, 1.2][i] ?? 0, 1e-3));
});

test('a rival still on its way gets the gap that follows from its distance and speed, then its real one', () => {
  const end = createRaceEnd(METRES);
  drive(end, [at(ME, METRES - 100, 50), at(0, METRES - 180, 40)], 2);
  const due = end.standings()[1];
  assert.ok(due && !due.crossed);
  near(due.gap, 2.5, 0.01);
  for (let i = 1; i <= 400; i++) end.step([at(ME, METRES + i * 50 * DT), at(0, METRES - 100 + i * 80 * DT, 80)], DT);
  const real = end.standings()[1];
  assert.ok(real?.crossed);
  near(real.gap, 1.25, 0.01);
});

test('the order of the cars still on their way settles as they really cross', () => {
  const end = createRaceEnd(METRES);
  drive(end, [at(ME, METRES - 20, 50), at(0, METRES - 60, 40), at(1, METRES - 70, 30)], 0.5);
  assert.deepEqual(order(end), [ME, 0, 1]);
  for (let i = 1; i <= 240; i++) end.step([at(ME, METRES + 5 + i * 50 * DT), at(0, METRES - 40 + i * 20 * DT, 20), at(1, METRES - 55 + i * 60 * DT, 60)], DT);
  assert.deepEqual(order(end), [ME, 1, 0]);
});

test('a car that stands still on the last metres neither ends nor loses the race, and its gap stays a number', () => {
  const end = createRaceEnd(METRES);
  for (let i = 0; i < 1200; i++) assert.equal(end.step([at(ME, METRES - 3, 0), at(0, METRES - 40, 0)], DT), false);
  assert.ok(end.standings().every(({ crossed, gap }) => !crossed && Number.isFinite(gap)));
  assert.equal(end.step([at(ME, METRES - 6, -5)], DT), false);
  assert.equal(end.step([at(ME, METRES + 0.1, 5)], DT), true);
});

test('a rival put back on the road beyond the line keeps the time it was due and wins nothing by it', () => {
  const end = createRaceEnd(METRES);
  drive(end, [at(ME, METRES - 10, 50), at(0, METRES - 1400, 0)], 0.5);
  const due = end.standings()[1]?.seconds ?? 0;
  end.step([at(ME, METRES + 200), at(0, METRES + 50, 50, 1)], DT);
  const carried = end.standings()[1];
  assert.ok(carried?.crossed && carried.seat === 0);
  near(carried.seconds, due, 1e-9);
});

test('what happens after the line changes no time', () => {
  const end = createRaceEnd(METRES);
  drive(end, [at(ME, METRES - 10, 50)], 0.5);
  const { seconds } = end.standings()[0] ?? { seconds: 0 };
  end.step([at(ME, METRES - 5, -20)], DT);
  assert.equal(end.step([at(ME, METRES + 1, 50)], DT), false);
  assert.equal(end.standings()[0]?.seconds, seconds);
  assert.ok(end.seconds > seconds);
});
