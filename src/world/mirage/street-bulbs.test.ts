import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { FRONTAGE } from './frontage.ts';
import { coarseLocator } from './ground-plan.ts';
import { planBulbs, STREET_BULBS } from './street-bulbs.ts';

const track = buildTrack(MIRAGE_COAST), bulbs = planBulbs(track), locate = coarseLocator(track);

test('the strings of bulbs hang over the pavement between the lamp posts and the houses', () => {
  assert.ok(bulbs.length > 500 && bulbs.length < 1000, String(bulbs.length));
  for (const [x, y, z] of bulbs) {
    const { station, lateral } = locate(x, z);
    assert.ok(lateral > STREET_BULBS.post.lateral - 0.3 && lateral < FRONTAGE.lateral + 0.2, lateral.toFixed(2));
    assert.ok(station > STREET_BULBS.from - 1 && station < STREET_BULBS.to + 1, station.toFixed(0));
    assert.ok(y > 5 && y < STREET_BULBS.post.height, y.toFixed(2));
  }
});

test('a string sags in the middle and its bulbs sit close together', () => {
  const heights = bulbs.map(([, y]) => y);
  assert.ok(Math.min(...heights) < Math.max(...heights) - STREET_BULBS.sag * 0.8);
  const gaps = bulbs.slice(1).map(([x, y, z], i) => Math.hypot(x - (bulbs[i]?.[0] ?? 0), y - (bulbs[i]?.[1] ?? 0), z - (bulbs[i]?.[2] ?? 0)));
  assert.ok(gaps.every((gap) => gap > 0.3 && gap < STREET_BULBS.every * 2.4), `${Math.min(...gaps)} ${Math.max(...gaps)}`);
});

test('the bulbs are warm white and never a colour of their own', () => {
  const [red, green, blue] = STREET_BULBS.tone;
  assert.ok(red > green && green > blue && blue > 0.15 && green > 0.45);
});
