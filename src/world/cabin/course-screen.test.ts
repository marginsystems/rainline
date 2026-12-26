import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { courseShape } from '../../hud/course-map.ts';
import { COURSE_SCREEN, onScreen, screenMap } from './course-screen.ts';

const { outline, branch } = courseShape(MIRAGE_COAST), map = screenMap(outline, branch?.outline);

test('the whole course fits in its part of the screen', () => {
  const { left, top, wide, tall } = COURSE_SCREEN.map;
  for (const { x, y } of [...map.points, ...map.branch]) assert.ok(x >= left - 1e-6 && x <= left + wide + 1e-6 && y >= top - 1e-6 && y <= top + tall + 1e-6);
  assert.ok(Math.max(...map.points.map(({ x }) => x)) - Math.min(...map.points.map(({ x }) => x)) > wide * 0.6);
});

test('the second way leaves the drawn road at the fork and comes back to it', () => {
  const ends = [map.branch[0], map.branch.at(-1)], middle = map.branch[Math.floor(map.branch.length / 2)];
  const off = (at: { readonly x: number; readonly y: number } | undefined): number => Math.min(...map.points.map(({ x, y }) => Math.hypot(x - (at?.x ?? 0), y - (at?.y ?? 0))));
  assert.ok(ends.every((end) => off(end) < COURSE_SCREEN.road.wide) && off(middle) > COURSE_SCREEN.road.edge, `${ends.map(off).join(' ')} ${off(middle)}`);
});

test('the dot sits on the line where the car is', () => {
  const [wide, tall] = COURSE_SCREEN.size;
  outline.forEach((point, i) => {
    const spot = onScreen(map, point), drawn = map.points[i];
    assert.ok(drawn && Math.abs(spot.x * wide - drawn.x) < 1e-6 && Math.abs(spot.y * tall - drawn.y) < 1e-6);
  });
});

test('the line stands between the map and the gear, and both labels stay clear of the digit', () => {
  const [wide, tall] = COURSE_SCREEN.size, { map: plan, line, gear, label, text } = COURSE_SCREEN, half = text.tall / tall / 2;
  assert.ok(line.across * wide > plan.left + plan.wide && line.across * wide + line.wide < gear.at[0] * wide && line.from + line.tall < 1);
  assert.ok(label.gear > half && label.gear + half < gear.at[1] - gear.tall / 2);
  assert.ok(label.mode - half > gear.at[1] + gear.tall / 2 && label.mode + half < 1);
});
