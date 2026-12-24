import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { LAND } from './ground-plan.ts';
import { HARBOUR, harbourPlace, quaySolid, quayTop } from './harbour.ts';

const track = buildTrack(MIRAGE_COAST), { place } = harbourPlace(track), [ox, oz] = place(0, 0), [ix, iz] = place(0, 1), position = quaySolid(track).geometry().getAttribute('position');
const corners = Array.from({ length: position.count }, (_, i) => ({ back: (position.getX(i) - ox) * (ix - ox) + (position.getZ(i) - oz) * (iz - oz), y: position.getY(i) }));

test('the harbour wall rises from the sea bed at its front', () => {
  const front = HARBOUR.quay.back - HARBOUR.quay.deep / 2, wall = corners.filter(({ back }) => Math.abs(back - front) < 0.01);
  assert.ok(wall.length >= 4, String(wall.length));
  assert.ok(Math.min(...wall.map(({ y }) => y)) < LAND.seaLevel - 3);
  assert.ok(Math.abs(Math.max(...wall.map(({ y }) => y)) - quayTop(0)) < 1e-4);
});

test('every terrace of the old town stands higher than the one before it', () => {
  const tops = HARBOUR.rows.map((_, level) => quayTop(level));
  assert.ok(tops.every((top, level) => level === 0 || top > (tops[level - 1] ?? 0) + 3), tops.join(' '));
});
