import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { JUMP_BOARD, jumpWords } from './jump-board.ts';
import { LIGHT_BOARD } from './signs.ts';
import { NIGHT } from './sky.ts';

test('the board says that the bridge is open and how fast to go', () => {
  assert.deepEqual(jumpWords('mph'), ['BRIDGE OPEN', 'JUMP AT 110 MPH']);
  assert.deepEqual(jumpWords('kmh'), ['BRIDGE OPEN', 'JUMP AT 180 KM/H']);
});

test('its amber lamps shine at night, yet the letters never drown in their own glow', () => {
  const { r, g, b } = new THREE.Color(LIGHT_BOARD.on).multiplyScalar(JUMP_BOARD.bright * NIGHT.exposure);
  assert.ok(r > 1.6 && r < 2.3 && g < r * 0.5 && b < g * 0.3, [r, g, b].map((part) => part.toFixed(2)).join(' '));
});
