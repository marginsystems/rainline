import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CRAFT_CALLS } from '../../../sim/mirage/craft-calls.ts';
import { boardWords, JUMP_BOARD } from './jump-board.ts';
import { NIGHT as STREET } from './night.ts';
import { LIGHT_BOARD } from './signs.ts';
import { NIGHT } from './sky.ts';

test('the board sends the driver left to the sky and the sea or on to the bridge, and says how fast to go', () => {
  assert.deepEqual(boardWords('mph'), { sky: ['SKY', 'SEA'], bridge: ['BRIDGE', 'JUMP AT', '110 MPH'] });
  assert.deepEqual(boardWords('kmh').bridge, ['BRIDGE', 'JUMP AT', '180 KM/H']);
  assert.ok(JUMP_BOARD.sky.left + JUMP_BOARD.sky.wide < JUMP_BOARD.split && JUMP_BOARD.bridge.left > JUMP_BOARD.split && JUMP_BOARD.bridge.left + JUMP_BOARD.bridge.wide <= LIGHT_BOARD.columns);
});

test('the hint on the display is gone while the driver reads the board', () => {
  const board = STREET.gantries.at(-1) ?? 0, { sign: [from, until] } = CRAFT_CALLS.fork;
  assert.ok(from < board - 75 && until >= board && until < board + 8, `${from} ${board} ${until}`);
});

test('its amber lamps shine at night, yet the letters never drown in their own glow', () => {
  const { r, g, b } = new THREE.Color(LIGHT_BOARD.on).multiplyScalar(JUMP_BOARD.bright * NIGHT.exposure);
  assert.ok(r > 1.6 && r < 2.3 && g < r * 0.5 && b < g * 0.3, [r, g, b].map((part) => part.toFixed(2)).join(' '));
});
