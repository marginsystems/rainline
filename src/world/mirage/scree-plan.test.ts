import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSE_METRES, STATION } from '../../../sim/mirage/course.ts';
import { LAND } from './ground-plan.ts';
import { ROADSIDE } from './roadside-plan.ts';
import { SCREE, screeLift } from './scree-plan.ts';

const everywhere = (visit: (station: number) => void): void => { for (let station = 0; station < COURSE_METRES; station += 3.7) visit(station); };

test('the road edge, the posts, the signs and the marker stones keep their ground', () => {
  everywhere((station) => { for (const lateral of [-14, 0, 11, ROADSIDE.posts.lateral, ROADSIDE.stones.lateral, SCREE.laterals[0]]) assert.equal(screeLift(station, lateral), 0); });
});

test('fallen soil lies only along the rock wall, never by the vineyard, in the tunnel or in the city', () => {
  for (const station of [(LAND.terracesFrom + LAND.terracesTo) / 2, STATION.tunnelFrom + 40, 1100, 1500]) assert.equal(screeLift(station, 15), 0, `station ${station}`);
  assert.ok(screeLift(STATION.tunnelFrom - 60, 15) > 0.1);
});

test('it rises gently away from the road and never stands as a wall', () => {
  let highest = 0;
  everywhere((station) => {
    let before = 0;
    for (let lateral = 13; lateral <= 16.9; lateral += 0.1) {
      const lift = screeLift(station, lateral);
      assert.ok(lift >= 0 && lift - before < 0.16, `${lift - before} m in ten centimetres at ${station}`);
      before = lift;
      highest = Math.max(highest, lift);
    }
    assert.ok(screeLift(station, 13.5) < 0.35);
  });
  assert.ok(highest > 1 && highest < 2.6, `${highest} m`);
});

test('one lap meets the next without a step', () => {
  for (const lateral of [13.6, 14.5, 15.5]) assert.ok(Math.abs(screeLift(COURSE_METRES - 0.01, lateral) - screeLift(0.01, lateral)) < 0.01);
});
