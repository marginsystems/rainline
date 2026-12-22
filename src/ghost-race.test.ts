import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeGhost, type GhostRun } from '../sim/ghost.ts';
import { chooseRival, ghostBoardFor, ghostClock, ghostLabel, GHOST_RACE, readOwnGhost, runFitsTime } from './ghost-race.ts';

const run: GhostRun = { hz: 10, frames: Array.from({ length: 601 }, (_, i) => ({ x: i, z: -i, yaw: 0, flags: 0 })) };
const data = encodeGhost(run) ?? '';
const other = encodeGhost({ hz: 10, frames: run.frames.slice(0, 500) }) ?? '';

test('race venues have a ghost board and the open world has none', () => {
  assert.equal(ghostBoardFor('coast'), 'coast-highway');
  assert.equal(ghostBoardFor('city'), 'switchback-ring');
  assert.equal(ghostBoardFor('beaver'), 'beaver-run');
  assert.equal(ghostBoardFor('world'), null);
  assert.equal(ghostBoardFor(null), null);
});

test('a stored best reads back as your own ghost, and anything else as none', () => {
  const own = readOwnGhost(JSON.stringify({ ms: 60000, data }));
  assert.ok(own);
  assert.equal(own.role, 'own');
  assert.equal(own.name, GHOST_RACE.ownName);
  assert.equal(own.run.frames.length, 601);
  for (const bad of [null, '', '{', 'null', JSON.stringify({ ms: 0, data }), JSON.stringify({ ms: 60000, data: 'nope' })]) assert.equal(readOwnGhost(bad), null);
});

test('the rival is the fastest ghost that is not your own run', () => {
  const own = readOwnGhost(JSON.stringify({ ms: 60000, data }));
  const entries = [
    { rank: 1, name: 'You', ms: 60000, data },
    { rank: 2, name: 'Broken', ms: 61000, data: 'AAAA' },
    { rank: 3, name: 'Liar', ms: 30000, data: other },
    { rank: 4, name: 'Night Racer', ms: 49900, data: other },
  ];
  const rival = chooseRival(entries, own);
  assert.ok(rival);
  assert.equal(rival.name, '4. Night Racer');
  assert.equal(rival.role, 'rival');
  assert.equal(chooseRival(entries, null)?.name, '1. You');
  assert.equal(chooseRival([], own), null);
});

test('a ghost carries its time on its tag and loops over its own lap', () => {
  const own = readOwnGhost(JSON.stringify({ ms: 60250, data }));
  assert.ok(own);
  assert.equal(ghostLabel(own), 'Your best  01:00.250');
  assert.equal(ghostClock(run, 12.5), 12.5);
  assert.equal(ghostClock(run, 65), 5);
});

test('a run whose length does not match its lap time is not raced', () => {
  assert.equal(runFitsTime(run, 60000), true);
  assert.equal(runFitsTime(run, 60900), true);
  assert.equal(runFitsTime(run, 30000), false);
  assert.equal(runFitsTime({ hz: 1, frames: Array.from({ length: 302 }, () => ({ x: 0, z: 0, yaw: 0, flags: 0 })) }, 301000), false);
  assert.equal(readOwnGhost(JSON.stringify({ ms: 90000, data })), null);
});
