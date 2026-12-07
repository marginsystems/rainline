import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { buildRoadMarkers, markerGeometry, planRoadMarkers, ROAD_MARKERS } from './road-markers.ts';

const world = buildWorld(MALIBU);
const centred = world.roads.filter((road) => road.kind === 'highway' || road.kind === 'canyon');
const LIFT = 0.012;

test('markers sit on the centre line, between the yellow stripes, facing along the road', () => {
  assert.ok(centred.length >= 2);
  for (const road of centred) {
    const markers = planRoadMarkers(road, LIFT, () => true);
    assert.ok(markers.length > road.length / ROAD_MARKERS.tangentSpacing * 0.85);
    for (const marker of markers) {
      const nearest = road.samples.reduce((best, candidate) => Math.hypot(candidate.x - marker.x, candidate.z - marker.z) < Math.hypot(best.x - marker.x, best.z - marker.z) ? candidate : best);
      const across = (marker.x - nearest.x) * nearest.nx + (marker.z - nearest.z) * nearest.nz;
      assert.ok(Math.abs(across) < ROAD_MARKERS.jitter + 1e-6);
      const facing = Math.cos(marker.yaw - Math.atan2(nearest.tx, nearest.tz));
      assert.ok(facing > 0.99);
      assert.equal(marker.y, LIFT - ROAD_MARKERS.sink);
    }
  }
});

test('markers close up through curves and some have popped off to a bare pad', () => {
  const canyon = centred.find((road) => road.kind === 'canyon');
  assert.ok(canyon);
  const gaps = planRoadMarkers(canyon, LIFT, () => true).map((marker, index, all) => {
    const next = all[index + 1];
    return next ? Math.hypot(next.x - marker.x, next.z - marker.z) : 0;
  }).filter((gap) => gap > 0);
  assert.ok(gaps.some((gap) => gap < ROAD_MARKERS.curveSpacing + 0.1));
  assert.ok(gaps.some((gap) => gap > ROAD_MARKERS.tangentSpacing - 0.1));
  const all = centred.flatMap((road) => planRoadMarkers(road, LIFT, () => true));
  const pads = all.filter((marker) => marker.kind === 'pad').length;
  assert.ok(pads > 0 && pads < all.length * 0.12);
  assert.ok(all.some((marker) => marker.shade < ROAD_MARKERS.shade[0]));
});

test('markers skip the gaps in the paint and repeat exactly', () => {
  const road = centred[0];
  assert.ok(road);
  const skipped = planRoadMarkers(road, LIFT, (s) => s > 200);
  const full = planRoadMarkers(road, LIFT, () => true);
  assert.ok(skipped.length < full.length);
  assert.deepEqual(planRoadMarkers(road, LIFT, () => true), full);
});

test('the marker body has two amber lenses sloping to a flat top and builds instanced', () => {
  const geometry = markerGeometry();
  assert.equal(geometry.getAttribute('position').count, 30);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox ?? new THREE.Box3();
  assert.ok(Math.abs(box.max.y - ROAD_MARKERS.height) < 1e-6 && Math.abs(box.max.x - ROAD_MARKERS.base / 2) < 1e-6);
  const group = buildRoadMarkers(centred.flatMap((road) => planRoadMarkers(road, LIFT, () => true)));
  assert.equal(group.children.length, 2);
});
