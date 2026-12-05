import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGarageExitState, GARAGE_EXIT, stepGarageExit } from './garage-exit.ts';

test('stepGarageExit requires releasing pedals before throttle or reverse exits the garage', () => {
  const state = createGarageExitState();
  assert.equal(stepGarageExit(state, 1, 0, false, 0), false);
  assert.equal(state.armed, false);
  assert.equal(stepGarageExit(state, 0, 0, false, 0), false);
  assert.equal(state.armed, true);
  assert.equal(stepGarageExit(state, 1, 0, false, 0.5), false);
  assert.equal(stepGarageExit(state, GARAGE_EXIT.driveThreshold + 0.05, 0, false, 0), true);
});

test('stepGarageExit allows reversing straight out or pressing the drive-out button', () => {
  const reverseState = createGarageExitState();
  stepGarageExit(reverseState, 0, 0, false, 0);
  assert.equal(stepGarageExit(reverseState, 0, GARAGE_EXIT.driveThreshold + 0.1, false, 0), true);

  const buttonState = createGarageExitState();
  assert.equal(stepGarageExit(buttonState, 1, 0, true, 2), true);
});
