import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VEHICLE_PHYS, wheelCompressionSpeed } from './spec.ts';

const still = { x: 0, y: 0, z: 0 }, mount = { x: 0.9, y: 0.46, z: 1.3 }, most = VEHICLE_PHYS.maxWheelTravelSpeed;

const pressed = (falling: number, climb?: number): number => wheelCompressionSpeed({ x: 0, y: -falling, z: 52 }, still, mount, 0, 1, 0, climb);

test('a damper feels the wheel move against the road, not the whole car going up or down a hill', () => {
  for (const climb of [-16, -9.6, -most - 0.1, -3, 0, 4, most + 0.1, 14]) assert.ok(Math.abs(pressed(-climb, climb)) < 1e-9, `${climb} m/s`);
  assert.ok(Math.abs(pressed(9.6 + 2, -9.6) - 2) < 1e-9 && Math.abs(pressed(9.6 - 2, -9.6) + 2) < 1e-9);
});

test('no landing presses a damper faster than it can move', () => {
  assert.equal(pressed(3), 3);
  assert.equal(pressed(40), most);
  assert.equal(pressed(-40), -most);
  assert.equal(pressed(40, -9), most);
});
