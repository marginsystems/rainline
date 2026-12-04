import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRoad, indexRoads, nearestRoad, onAnyRoad, roadAsTrack, roadPointAt, roadSample, type RoadLayout } from './roads.ts';

const straight: RoadLayout = { id: 'a', name: 'A', kind: 'street', closed: false, halfWidth: 6, points: [[0, 0], [0, 100], [0, 200]] };
const loop: RoadLayout = { id: 'l', name: 'L', kind: 'highway', closed: true, halfWidth: 7, points: [[0, 0], [300, 0], [300, 300], [0, 300]] };

test('an open road runs from its first point to its last at even spacing', () => {
  const road = buildRoad(straight);
  const first = roadSample(road, 0), last = roadSample(road, road.samples.length - 1);
  assert.ok(Math.hypot(first.x, first.z) < 1e-6);
  assert.ok(Math.hypot(last.x, last.z - 200) < 1e-6);
  assert.ok(Math.abs(road.length - 200) < 0.5);
  for (let i = 1; i < road.samples.length; i++) {
    const a = roadSample(road, i - 1), b = roadSample(road, i);
    assert.ok(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - road.spacing) < 0.05);
  }
});

test('an open road clamps instead of wrapping past its ends', () => {
  const road = buildRoad(straight);
  assert.equal(roadSample(road, -5), roadSample(road, 0));
  assert.equal(roadSample(road, road.samples.length + 9), roadSample(road, road.samples.length - 1));
});

test('control points sit at their arc length', () => {
  const road = buildRoad(straight);
  assert.ok(Math.abs((road.controlAt[1] ?? 0) - 100) < 0.5);
  assert.ok(Math.abs((road.controlAt[2] ?? 0) - road.length) < 1e-6);
});

test('a closed road becomes a track the traffic can drive', () => {
  const track = roadAsTrack(buildRoad(loop));
  const a = track.samples[track.samples.length - 1], b = track.samples[0];
  assert.ok(a && b);
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < track.spacing * 1.1);
  assert.throws(() => roadAsTrack(buildRoad(straight)));
});

test('the road index finds the nearest road and whether a point is on it', () => {
  const index = indexRoads([buildRoad(straight), buildRoad(loop)]);
  const hit = nearestRoad(index, 4, 50, 30);
  assert.ok(hit);
  assert.equal(hit.road.id, 'a');
  assert.ok(Math.abs(Math.abs(hit.lateral) - 4) < 0.6);
  assert.equal(onAnyRoad(index, 4, 50)?.id, 'a');
  assert.equal(onAnyRoad(index, 40, 50), null);
  assert.equal(nearestRoad(index, 150, 150, 20), null);
});

test('roadPointAt interpolates smoothly between road samples without 4-metre jumps', () => {
  const road = buildRoad(straight);
  const a = roadPointAt(road, 10);
  const b = roadPointAt(road, 10.5);
  const c = roadPointAt(road, 11);
  assert.ok(Math.abs(b.z - a.z - 0.5) < 0.05, `expected 0.5m step, got ${b.z - a.z}`);
  assert.ok(Math.abs(c.z - b.z - 0.5) < 0.05, `expected 0.5m step, got ${c.z - b.z}`);
  assert.ok(Math.abs(Math.hypot(b.tx, b.tz) - 1) < 1e-6);
  const closedRoad = buildRoad(loop);
  const wrapped = roadPointAt(closedRoad, closedRoad.length + 1.5);
  const start = roadPointAt(closedRoad, 1.5);
  assert.ok(Math.hypot(wrapped.x - start.x, wrapped.z - start.z) < 1e-4);
});
