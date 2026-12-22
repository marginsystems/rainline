import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courseOutline, fitCourse, litTicks, OPEN_LOOK, pointOnCourse, tickAngle } from './open-look.ts';

test('the dial sweeps from one end to the other and lights with the revs', () => {
  assert.equal(tickAngle(0), OPEN_LOOK.sweep[0]);
  assert.equal(tickAngle(OPEN_LOOK.ticks - 1), OPEN_LOOK.sweep[1]);
  assert.equal(litTicks(-1), 0);
  assert.equal(litTicks(2), OPEN_LOOK.ticks);
  assert.ok(litTicks(0.8) > litTicks(0.4));
});

test('the course map keeps its shape and stays inside the frame', () => {
  const course = fitCourse([{ x: -100, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 50 }, { x: -100, z: 50 }], 118, 9);
  for (const { x, y } of course) assert.ok(x >= 9 - 1e-6 && x <= 109 + 1e-6 && y >= 9 - 1e-6 && y <= 109 + 1e-6);
  const [a, b, c] = course;
  assert.ok(a && b && c);
  assert.ok(Math.abs((b.x - a.x) / (c.y - b.y) - 4) < 1e-6);
});

test('the marker runs along the course and meets itself at the line', () => {
  const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  assert.deepEqual(pointOnCourse(square, 0.125), { x: 5, y: 0 });
  assert.deepEqual(pointOnCourse(square, 1), pointOnCourse(square, 0));
  assert.deepEqual(pointOnCourse(square, 0.875), { x: 0, y: 5 });
});

test('the outline thins a long course to a drawable number of points', () => {
  const outline = courseOutline(Array.from({ length: 3200 }, (_, i) => ({ x: i, z: 0 })));
  assert.ok(outline.length >= OPEN_LOOK.mapPoints && outline.length < OPEN_LOOK.mapPoints * 2);
});
