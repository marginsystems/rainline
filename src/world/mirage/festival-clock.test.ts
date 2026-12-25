import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import { festivalClock } from './festival-clock.ts';

test('a visible reset changes the phase only when the old display has faded completely', () => {
  const clock = festivalClock(), dt = 1 / 60;
  const advance = (station: number, lap: number) => clock.advance({ station, lap, dt }, 1, 2);
  advance(1200, 2);
  for (let i = 0; i < 180; i++) advance(1200, 2);
  let before = clock.seconds, strength = 1, changes = 0;
  for (let i = 0; i < 36; i++) {
    const now = advance(1100, 1);
    if (clock.seconds < before) {
      assert.equal(now, 0);
      changes++;
    }
    assert.ok(Math.abs(now - strength) < 0.11);
    strength = now;
    before = clock.seconds;
  }
  assert.equal(changes, 1);
  assert.equal(strength, 1);
  assert.ok(Math.abs(clock.seconds - 2.6) < 1e-6);
});

test('crossing the line continues the flight and an unseen reset starts at the new phase', () => {
  const clock = festivalClock(), dt = 0.1;
  clock.advance({ station: COURSE_METRES - 2, lap: 1, dt }, 1, 3);
  assert.equal(clock.advance({ station: 1, lap: 2, dt }, 1), 1);
  assert.equal(clock.seconds, 3.1);
  assert.equal(clock.advance({ station: 900, lap: 2, dt }, 0), 0);
  assert.equal(clock.advance({ station: 1300, lap: 2, dt }, 1, 1.6), 1);
  assert.equal(clock.seconds, 1.6);
});
