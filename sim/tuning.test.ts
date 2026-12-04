import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR_TUNE_IDS, carTuneFor, DEFAULT_TUNE_ID, parseTuneId } from './tuning.ts';

test('handling tune defaults to street and differentiates drift and grip profiles', () => {
  assert.equal(DEFAULT_TUNE_ID, 'street');
  assert.equal(parseTuneId(null), 'street');
  assert.equal(parseTuneId('rally'), 'street');
  for (const id of CAR_TUNE_IDS) assert.equal(parseTuneId(id), id);
  const drift = carTuneFor('drift');
  const grip = carTuneFor('grip');
  assert.ok(drift.slideGripScale < 1 && drift.driftYawScale > 1);
  assert.ok(grip.gripScale > 1 && grip.lateralLimitScale > 1);
});
