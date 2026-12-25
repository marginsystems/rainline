import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCADE, arcadeRunOf, createArcadeScores, readArcade, type ArcadeSdk, type ArcadeUnit } from './arcade.ts';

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

test('every venue has its own board, and another for its races', () => {
  const boards = Object.values(ARCADE.boards).flatMap((board) => [board, board + ARCADE.raceSuffix]);
  assert.equal(new Set(boards).size, 2 * Object.keys(ARCADE.boards).length);
  for (const board of boards) assert.match(board, /^(?=.{1,32}$)[a-z0-9]+(?:-[a-z0-9]+)*$/);
});

test('a race has traffic and rivals, and a road with only one of them counts for no board', () => {
  assert.equal(arcadeRunOf(false, false), 'solo');
  assert.equal(arcadeRunOf(true, true), 'race');
  assert.equal(arcadeRunOf(true, false), null);
  assert.equal(arcadeRunOf(false, true), null);
});

test('races and solo runs keep their own bests', () => {
  const { sdk, sent } = recorder();
  const scores = createArcadeScores(sdk, 'mirage');
  scores.lap(60, 0, 'solo');
  scores.drift(5000, 'solo');
  scores.lap(71, 0, 'race');
  scores.drift(900, 'race');
  scores.lap(74, 0, 'race');
  assert.deepEqual(sent, [
    [60000, 'ms', 'mirage-coast'],
    [5000, 'pts', 'mirage-coast'],
    [71000, 'ms', 'mirage-coast-race'],
    [900, 'pts', 'mirage-coast-race'],
  ]);
});

test('only a faster lap is reported, in milliseconds', () => {
  const { sdk, sent } = recorder();
  const scores = createArcadeScores(sdk, 'city');
  scores.lap(62.4, 0, 'solo');
  scores.lap(63.1, 0, 'solo');
  scores.lap(58.25, 0, 'solo');
  assert.deepEqual(sent, [
    [62400, 'ms', 'midnight-loop'],
    [58250, 'ms', 'midnight-loop'],
  ]);
});

test('drift venues report a better drift as points, and ignore kicks', () => {
  const { sdk, sent } = recorder();
  const scores = createArcadeScores(sdk, 'coast');
  scores.drift(1200.4, 'solo');
  scores.drift(900, 'solo');
  scores.drift(4500, 'solo');
  scores.lap(70, 12, 'solo');
  assert.deepEqual(sent, [
    [1200, 'pts', 'coast-highway'],
    [4500, 'pts', 'coast-highway'],
    [70000, 'ms', 'coast-highway'],
  ]);
});

test('Beaver Run reports the most kicks in a lap as points, and ignores drifts', () => {
  const { sdk, sent } = recorder();
  const scores = createArcadeScores(sdk, 'beaver');
  scores.drift(3000, 'solo');
  scores.lap(80, 9, 'solo');
  scores.lap(85, 4, 'solo');
  scores.lap(90, 0, 'solo');
  assert.deepEqual(sent, [
    [80000, 'ms', 'beaver-run'],
    [9, 'pts', 'beaver-run'],
  ]);
});

test('without the arcade nothing is sent and nothing breaks', () => {
  const scores = createArcadeScores(null, 'coast');
  scores.lap(60, 3, 'solo');
  scores.drift(500, 'solo');
});

test('a guest keeps one tag through every change of road, even in a browser that stores nothing', (t) => {
  const guests: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const { player_name, guest_token } = JSON.parse(String(init.body));
    guests.push({ player_name, guest_token });
    return new Response('{}');
  });
  const root: { parent?: object; location: { hostname: string } } = { location: { hostname: 'rainline.openwebarcade.com' } };
  root.parent = root;
  readArcade(root)?.score(900, 'pts', 'malibu');
  readArcade(root)?.score(800, 'pts', 'coast-highway');
  assert.equal(guests.length, 2);
  assert.deepEqual(guests[0], guests[1]);
});
