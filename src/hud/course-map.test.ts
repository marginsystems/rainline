import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR } from '../../sim/car.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { RIVALS } from '../../sim/mirage/rivals.ts';
import { buildTrack, MIDNIGHT_LOOP } from '../../sim/track.ts';
import { fake, withFakeDom, type FakeElement } from '../../test/fake-dom.ts';
import { rivalLabel } from '../world/rival-fleet.ts';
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

test('every Mirage Coast station stays within a tenth of a map pixel, including the short closing segment', () => {
  const { samples, length } = buildTrack(MIRAGE_COAST);
  const full = fitCourse(samples, COURSE_MAP.size, COURSE_MAP.inset);
  const thin = fitCourse(courseOutline(samples), COURSE_MAP.size, COURSE_MAP.inset);
  samples.forEach(({ s }, i) => {
    const at = pointOnCourse(thin.points, s / length), expected = full.points[i];
    assert.ok(expected && Math.hypot(at.x - expected.x, at.y - expected.y) < 0.1, String(s));
  });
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

const centre = (dot: FakeElement): readonly [number, number] => [Number(dot.getAttribute('cx')), Number(dot.getAttribute('cy'))];

test('a packed starting grid stays distinct through the line and the player draws on top', () => {
  withFakeDom(() => {
    const map = createCourseMap(), root = fake(map.element), course = courseShape(MIRAGE_COAST);
    map.setCourse(course);
    let previous: readonly (readonly [number, number])[] = [];
    for (let distance = -CAR.gridMetresBeforeLine; distance < 50; distance++) {
      const rivals = RIVALS.grid.map(({ ahead }, seat) => ({ seat, distance: distance + ahead }));
      map.update((distance + course.metres) % course.metres / course.metres, 1 / 60, distance >= 0, rivals);
      const field = root.byClass('map-rival'), player = root.byClass('mark')[0];
      assert.ok(player && player.parent?.children.at(-1) === player);
      assert.equal(field.length, rivals.length);
      field.forEach((dot, seat) => assert.equal(dot.styles.get('--paint'), rivalLabel(seat).swatch));
      const positions = [...field, player].map(centre);
      positions.forEach(([x, y], i) => {
        const last = previous[i];
        if (last) assert.ok(Math.hypot(x - last[0], y - last[1]) < 1);
        for (const [px, py] of positions.slice(i + 1)) assert.ok(Math.hypot(x - px, y - py) >= COURSE_MAP.rivalSpacing);
      });
      previous = positions;
    }
  });
});

test('rivals move with a stationary player, wrap independently and clear for time trial and track changes', () => {
  withFakeDom(() => {
    const map = createCourseMap(), root = fake(map.element), course = courseShape(MIRAGE_COAST);
    const { points } = fitCourse(course.outline, COURSE_MAP.size, COURSE_MAP.inset);
    map.setCourse(course);
    const update = (share: number): void => map.update(0.5, 1 / 60, true, [{ seat: 1, distance: share * course.metres }]);
    for (let i = 0; i < 60; i++) update(0.99);
    const dot = root.byClass('map-rival')[0];
    assert.ok(dot);
    const before = centre(dot);
    for (let i = 0; i < 60; i++) update(1.02);
    const [x, y] = centre(dot), after = pointOnCourse(points, 0.02);
    assert.ok(Math.hypot(x - before[0], y - before[1]) > 5);
    assert.ok(Math.hypot(x - after.x, y - after.y) < 0.2);
    map.update(0.5, 1 / 60);
    assert.equal(root.byClass('map-rival').length, 0);
    assert.equal(root.byClass('map-stem').length, 0);
    update(0.5);
    map.setCourse(courseShape(MIDNIGHT_LOOP));
    assert.equal(root.byClass('map-rival').length, 0);
    assert.equal(root.byClass('map-stem').length, 0);
  });
});

test('a mid-course start puts the player on the same stretch as the pack before the first moving frame', () => {
  withFakeDom(() => {
    const map = createCourseMap(), course = courseShape(MIRAGE_COAST);
    map.setCourse(course);
    map.update(0.42, 0, false, [{ seat: 0, distance: course.metres * 0.42 }]);
    const root = fake(map.element), mark = root.byClass('mark')[0], dot = root.byClass('map-rival')[0];
    assert.ok(mark && dot);
    const [x, y] = centre(mark), [u, v] = centre(dot);
    assert.ok(Math.hypot(x - u, y - v) < COURSE_MAP.rivalSpacing * 2);
  });
});
