import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR_LOOK, shouldTriggerBackfire } from './car-model.ts';

test('shouldTriggerBackfire fires on high-speed throttle upshifts and high-RPM throttle lifts only', () => {
  assert.equal(shouldTriggerBackfire(2, 1, 0.9, 0.9, 0.8, CAR_LOOK.backfireMinSpeed + 6), true);
  assert.equal(shouldTriggerBackfire(2, 1, 0.2, 0.2, 0.8, CAR_LOOK.backfireMinSpeed + 6), false);
  assert.equal(shouldTriggerBackfire(2, 1, 0.9, 0.9, 0.8, CAR_LOOK.backfireMinSpeed - 2), false);
  assert.equal(shouldTriggerBackfire(3, 3, 0.05, 0.9, CAR_LOOK.backfireLiftRpm + 0.1, CAR_LOOK.backfireMinSpeed + 8), true);
  assert.equal(shouldTriggerBackfire(3, 3, 0.05, 0.9, CAR_LOOK.backfireLiftRpm - 0.2, CAR_LOOK.backfireMinSpeed + 8), false);
  assert.equal(shouldTriggerBackfire(3, 3, 0.8, 0.8, 0.9, CAR_LOOK.backfireMinSpeed + 8), false);
});
