import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageTitle, pauseDetail } from './hud.ts';

test('the pause screen says where the run was left', () => {
  assert.equal(pauseDetail('Mirage Coast', { lap: 2, lapSeconds: 41.21, lastLap: 50, bestLap: 50 }), 'Mirage Coast  ·  Lap 2  ·  0:41.210');
  assert.equal(pauseDetail('Mirage Coast', { lap: 0, lapSeconds: 0, lastLap: null, bestLap: null }), 'Mirage Coast  ·  Lap 1  ·  0:00.000');
  assert.equal(pauseDetail('Mirage Coast', { lap: 2, laps: 3, lapSeconds: 41.21, lastLap: 50, bestLap: 50 }), 'Mirage Coast  ·  Lap 2/3  ·  0:41.210');
  assert.equal(pauseDetail('Mirage Coast', null), 'Mirage Coast');
});

test('the page title names the course that is on', () => {
  assert.equal(pageTitle('Strada V10 · Mirage Coast'), 'Rainline · Strada V10 · Mirage Coast');
});
