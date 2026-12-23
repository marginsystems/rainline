import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST, STATION } from './course.ts';
import { planRaceLine, RACE_LINE } from './race-line.ts';

const track = buildTrack(MIRAGE_COAST), line = planRaceLine(track), REACH = 7.5;

test('the racing line stays on the road and joins up at the finish', () => {
  for (let station = 0; station < track.length; station += 5) assert.ok(Math.abs(line.offsetAt(station)) < REACH, `${line.offsetAt(station)} at ${station}`);
  assert.ok(Math.abs(line.offsetAt(0) - line.offsetAt(track.length)) < 0.5);
});

test('the pace is quick, never faster than the brakes can shed, and right for the ramp', () => {
  for (let station = 0; station < track.length; station += 12) {
    const now = line.speedAt(station), next = line.speedAt(station + 12);
    assert.ok(now > 25 && now <= RACE_LINE.top + 0.01, `${now} at ${station}`);
    assert.ok(now * now <= next * next + 2 * RACE_LINE.braking * 12 * 1.6, `${now} to ${next} at ${station}`);
  }
  assert.ok(line.speedAt(STATION.rampTo - 5) > 40);
});
