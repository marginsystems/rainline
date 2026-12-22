import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCADE, createArcadeScores, readArcade, type ArcadeSdk, type ArcadeUnit } from './arcade.ts';

type Sent = [number, ArcadeUnit, string];

function recorder(): { sdk: ArcadeSdk; sent: Sent[] } {
  const sent: Sent[] = [];
  return { sdk: { score: (value, unit, board) => void sent.push([value, unit, board]) }, sent };
}

test('a page without the arcade, or with a broken one, reads as none', () => {
  assert.equal(readArcade(undefined), null);
  assert.equal(readArcade({}), null);
  assert.equal(readArcade({ [ARCADE.global]: { score: 3 } }), null);
});

test('the arcade SDK receives the score with its unit and board', () => {
  const calls: unknown[][] = [];
  const owa = { score: (...args: unknown[]) => calls.push(args) };
  const sdk = readArcade({ [ARCADE.global]: owa });
  assert.ok(sdk);
  sdk.score(61250, 'ms', 'coast-highway');
  assert.deepEqual(calls, [[61250, { unit: 'ms', board: 'coast-highway' }]]);
});

test('every venue has its own board', () => {
  assert.equal(new Set(Object.values(ARCADE.boards)).size, Object.keys(ARCADE.boards).length);
});

test('only a faster lap is reported, in milliseconds', () => {
  const { sdk, sent } = recorder();
  const scores = createArcadeScores(sdk, 'city');
  scores.lap(62.4, 0);
  scores.lap(63.1, 0);
  scores.lap(58.25, 0);
  assert.deepEqual(sent, [
    [62400, 'ms', 'switchback-ring'],
    [58250, 'ms', 'switchback-ring'],
  ]);
});

test('drift venues report a better drift as points, and ignore kicks', () => {
  const { sdk, sent } = recorder();
  const scores = createArcadeScores(sdk, 'coast');
  scores.drift(1200.4);
  scores.drift(900);
  scores.drift(4500);
  scores.lap(70, 12);
  assert.deepEqual(sent, [
    [1200, 'pts', 'coast-highway'],
    [4500, 'pts', 'coast-highway'],
    [70000, 'ms', 'coast-highway'],
  ]);
});

test('Beaver Run reports the most kicks in a lap as points, and ignores drifts', () => {
  const { sdk, sent } = recorder();
  const scores = createArcadeScores(sdk, 'beaver');
  scores.drift(3000);
  scores.lap(80, 9);
  scores.lap(85, 4);
  scores.lap(90, 0);
  assert.deepEqual(sent, [
    [80000, 'ms', 'beaver-run'],
    [9, 'pts', 'beaver-run'],
  ]);
});

test('without the arcade nothing is sent and nothing breaks', () => {
  const scores = createArcadeScores(null, 'coast');
  scores.lap(60, 3);
  scores.drift(500);
});
