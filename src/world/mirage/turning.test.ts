import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { LIFT_GLSL, nightAt, riseLift, sinkLift, TURNING, TURN_GLSL } from './turning.ts';

const STEP = 1 / 144, AWAY = [0, 40, 200, 600, 1500] as const, UP = [-0.2, 0, 0.1, 0.4, 1] as const;
const moments = Array.from({ length: Math.round(1 / STEP) + 1 }, (_, i) => i * STEP);

test('the night city waits under the ground by day and stands on it by night', () => {
  const { walls, beacons } = planCity(buildTrack(MIRAGE_COAST));
  let top = -Infinity;
  for (let i = 1; i < walls.positions.length; i += 3) top = Math.max(top, walls.positions[i] ?? 0);
  for (const [, y] of beacons) top = Math.max(top, y);
  for (const away of AWAY) {
    assert.ok(top + riseLift(0, away) < 0, `${top}`);
    assert.equal(Math.abs(riseLift(1, away)), 0);
  }
});

test('the old town stands by day and is under the ground by night', () => {
  for (const away of AWAY) {
    assert.equal(Math.abs(sinkLift(0, away)), 0);
    assert.equal(sinkLift(1, away), -TURNING.sink.metres);
  }
});

test('the city only ever rises, comes to rest gently, and the streets nearby stand first', () => {
  for (const away of AWAY) for (const [i, turned] of moments.entries()) {
    const now = riseLift(turned, away), next = riseLift(moments[i + 1] ?? 1, away);
    assert.ok(next >= now - 1e-9, `${turned} ${away}`);
    if (now > -2) assert.ok(next - now < 0.7, `${next - now}`);
    assert.ok(riseLift(turned, 0) >= now - 1e-9 && sinkLift(turned, 0) <= sinkLift(turned, away) + 1e-9);
  }
});

test('the sky turns in small steps, first above and last where the sun went down', () => {
  for (const up of UP) {
    assert.equal(nightAt(0, up), 0);
    assert.equal(nightAt(1, up), 1);
    for (const [i, turned] of moments.entries()) {
      const now = nightAt(turned, up), next = nightAt(moments[i + 1] ?? 1, up);
      assert.ok(next >= now && next - now < 0.02, `${turned} ${up}`);
      assert.ok(nightAt(turned, 1) >= now);
    }
  }
});

test('the graphics card moves things by the same numbers', () => {
  const { rise, sink, farMetres, sky } = TURNING;
  for (const value of [rise.metres, sink.metres, rise.waits, sink.waits, farMetres]) assert.ok(LIFT_GLSL.includes(String(value)), String(value));
  for (const value of [sky.lags, sky.high]) assert.ok(TURN_GLSL.includes(String(value)), String(value));
});
