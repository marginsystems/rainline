import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEADLIGHT_DAY, headlightShare } from './headlight-daylight.ts';

test('headlights keep full strength at night', () => {
  assert.equal(headlightShare(0, HEADLIGHT_DAY.beamShare), 1);
  assert.equal(headlightShare(HEADLIGHT_DAY.fadeFrom, HEADLIGHT_DAY.beamShare), 1);
});

test('headlights drop to their day share in full daylight', () => {
  assert.ok(Math.abs(headlightShare(1, HEADLIGHT_DAY.beamShare) - HEADLIGHT_DAY.beamShare) < 1e-9);
  assert.ok(Math.abs(headlightShare(HEADLIGHT_DAY.fadeTo, HEADLIGHT_DAY.glareShare) - HEADLIGHT_DAY.glareShare) < 1e-9);
});

test('headlights fade steadily through dusk', () => {
  const dusk = headlightShare((HEADLIGHT_DAY.fadeFrom + HEADLIGHT_DAY.fadeTo) / 2, HEADLIGHT_DAY.beamShare);
  assert.ok(dusk < 1 && dusk > HEADLIGHT_DAY.beamShare);
  assert.ok(Math.abs(dusk - (1 + HEADLIGHT_DAY.beamShare) / 2) < 1e-9);
});
