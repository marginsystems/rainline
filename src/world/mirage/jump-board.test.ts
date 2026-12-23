import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jumpWords } from './jump-board.ts';

test('the board says that the bridge is open and how fast to go', () => {
  assert.deepEqual(jumpWords('mph'), ['BRIDGE OPEN', 'JUMP AT 110 MPH']);
  assert.deepEqual(jumpWords('kmh'), ['BRIDGE OPEN', 'JUMP AT 180 KM/H']);
});
