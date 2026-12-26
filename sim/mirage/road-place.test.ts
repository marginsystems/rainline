import assert from 'node:assert/strict';
import { test } from 'node:test';
import { railOffset } from '../relief.ts';
import { buildTrack, frameAlong } from '../track.ts';
import { COURSE_RELIEF, MIRAGE_COAST } from './course.ts';
import { blankFrame, corridorAt, headingAt, nearTurn, spotOf } from './road-place.ts';
import { createWays, SKY } from './sky-way.ts';

const track = buildTrack(MIRAGE_COAST);

test('a place on the road is found again from its world position, also a few metres off', () => {
  const frame = blankFrame();
  for (let distance = 7; distance < track.length * 2; distance += 131) {
    for (const lateral of [-8, -2.5, 0, 6]) {
      frameAlong(track, distance, frame);
      const x = frame.x + frame.nx * lateral, z = frame.z + frame.nz * lateral, spot = spotOf(track, x, z, distance + 3), back = blankFrame();
      frameAlong(track, spot.distance, back);
      assert.ok(Math.hypot(back.x + back.nx * spot.lateral - x, back.z + back.nz * spot.lateral - z) < 0.0005, `${distance} ${lateral}`);
      assert.ok(Math.abs(spot.distance - distance) < 0.2 && Math.abs(spot.lateral - lateral) < 0.02, `${distance} ${lateral} became ${spot.distance} ${spot.lateral}`);
    }
  }
});

test('headings go on turning past a full circle', () => {
  assert.ok(Math.abs(headingAt({ x: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: -1 }) - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(nearTurn(-3.1, 3.1) - (Math.PI * 2 - 3.1)) < 1e-9);
  assert.ok(Math.abs(nearTurn(0.1, Math.PI * 4) - (Math.PI * 4 + 0.1)) < 1e-9);
});

test('the corridor follows the rail, which stands closer on the bridge', () => {
  const frame = blankFrame();
  frameAlong(track, 1500, frame);
  const bridge = corridorAt(track, COURSE_RELIEF, 1500, frame, 0.02, true);
  frameAlong(track, 300, frame);
  const open = corridorAt(track, COURSE_RELIEF, 300 + track.length, frame, 0.02, true);
  assert.ok(bridge.room > 8 && bridge.room < open.room - 2, `${bridge.room} ${open.room}`);
  assert.equal(corridorAt(track, COURSE_RELIEF, 300, frame, 0, false).bend, 0);
});

test('on the sky way the corridor stands on the nearer rail, also where the two sides differ', () => {
  const { sky } = createWays(track), { relief } = sky.track, frame = blankFrame();
  assert.ok(relief);
  for (let along = SKY.nose + 6; along < SKY.leaps - 6; along += 7) {
    frameAlong(sky.track, along, frame);
    for (const side of [-1, 1] as const) {
      const rail = railOffset(sky.track, relief, along, side), { x, z, tx, tz, room } = corridorAt(sky.track, relief, along, frame, 0.02, true, side * (rail - 3));
      const reach = ((frame.x + frame.nx * rail * side - x) * tz - (frame.z + frame.nz * rail * side - z) * tx) * side;
      assert.ok(Math.abs(reach - room) < 0.1, `${along}, side ${side}: the rail is ${reach} away and the room is ${room}`);
    }
  }
});
