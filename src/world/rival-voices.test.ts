import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RIVALS } from '../../sim/mirage/rivals.ts';
import { createRivalVoices, RIVAL_VOICE } from './rival-voices.ts';

test('every rival has its own engine and tyre sound, and nothing sounds before something happens', () => {
  const { all, engines, skids } = createRivalVoices();
  assert.equal(RIVAL_VOICE.seats, RIVALS.grid.length);
  assert.equal(skids.length, RIVALS.grid.length);
  assert.equal(new Set(engines.map(({ sound }) => sound)).size, RIVALS.grid.length);
  assert.equal(new Set(all).size, all.length);
  for (const { loud, takes, near, reach } of all) assert.ok(loud === 0 && takes === 0 && near < reach);
});
