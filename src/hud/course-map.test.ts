import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIDNIGHT_LOOP } from '../../sim/track.ts';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { COURSE_MAP, courseOutline, coursePath, courseShape, createCourseMap, fitCourse, pointOnCourse } from './course-map.ts';

test('the course fills its frame edge to edge and keeps its shape, so it can sit on the screen margin', () => {
  const course = fitCourse([{ x: -100, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 50 }, { x: -100, z: 50 }], 118, 9);
  assert.equal(course.width, 118);
  assert.equal(course.height, 43);
  assert.deepEqual(course.points[0], { x: 9, y: 9 });
  assert.deepEqual(course.points[2], { x: 109, y: 34 });
});

test('the marker runs along the course and meets itself at the line', () => {
  const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  assert.deepEqual(pointOnCourse(square, 0.125), { x: 5, y: 0 });
  assert.deepEqual(pointOnCourse(square, 1), pointOnCourse(square, 0));
  assert.deepEqual(pointOnCourse(square, 0.875), { x: 0, y: 5 });
  assert.equal(coursePath(square.slice(0, 2)), 'M0.0 0.0L10.0 0.0Z');
});

test('the outline thins a long course to a drawable number of points', () => {
  const outline = courseOutline(Array.from({ length: 3200 }, (_, i) => ({ x: i, z: 0 })));
  assert.ok(outline.length >= COURSE_MAP.points && outline.length < COURSE_MAP.points * 2);
});

test('a layout gives the lobby card its outline and its length', () => {
  const course = courseShape(MIDNIGHT_LOOP);
  assert.ok(course.metres > 2900 && course.metres < 3100);
  assert.ok(course.outline.length >= COURSE_MAP.points);
});

test('the map hides without a course and draws the distance done', () => {
  withFakeDom(() => {
    const map = createCourseMap(), element = fake(map.element);
    assert.equal(element.hidden, true);
    map.setCourse(courseShape(MIDNIGHT_LOOP));
    assert.equal(element.hidden, false);
    for (let i = 0; i < 200; i++) map.update(0.25, 1 / 60);
    assert.match(element.byClass('done')[0]?.getAttribute('stroke-dasharray') ?? '', /^0\.25/);
    map.setCourse(null);
    assert.equal(element.hidden, true);
  });
});

test('nothing counts as driven before the start line, and a finished lap fades out', () => {
  withFakeDom(() => {
    const map = createCourseMap(), element = fake(map.element);
    map.setCourse(courseShape(MIDNIGHT_LOOP));
    const dash = (): string => element.byClass('done')[0]?.getAttribute('stroke-dasharray') ?? '';
    const past = (): number => Number(element.byClass('past')[0]?.getAttribute('opacity'));
    for (let i = 0; i < 60; i++) map.update(0.99, 1 / 60, false);
    assert.match(dash(), /^0\.0000/);
    map.update(0.001, 1 / 60, true);
    assert.equal(past(), 0);
    for (let i = 0; i < 200; i++) map.update(0.4, 1 / 60, true);
    for (let i = 0; i < 200; i++) map.update(0.8, 1 / 60, true);
    map.update(0.001, 1 / 60, true);
    assert.match(dash(), /^0\.00/);
    assert.ok(past() > 0.8 && past() <= 1);
    for (let i = 0; i < 120; i++) map.update(0.01, 1 / 60, true);
    assert.equal(past(), 0);
  });
});
