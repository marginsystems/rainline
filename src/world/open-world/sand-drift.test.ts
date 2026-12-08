import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { indexRoads, onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt } from '../../../sim/world/world.ts';
import { planSandDrift, SAND_DRIFT, sandDriftGeometry } from './sand-drift.ts';

const world = buildWorld(MALIBU);
const stations = planSandDrift(world);

test('sand drifts onto the highway only where open beach lies beyond the edge', () => {
  assert.ok(stations.length > 1000);
  const streets = indexRoads(world.roads.filter((road) => road.kind !== 'highway'));
  for (const station of stations) {
    const beyondX = station.x + station.nx * SAND_DRIFT.probe, beyondZ = station.z + station.nz * SAND_DRIFT.probe;
    assert.ok(beyondZ >= sandStartAt(world, beyondX));
    assert.equal(onAnyRoad(streets, station.x, station.z), null);
    assert.ok(Math.abs(station.nx * station.tx + station.nz * station.tz) < 1e-6);
  }
});

test('the drift fans in and out along the shoulder rather than holding one width', () => {
  const reaches = stations.map((station) => station.reach);
  const [low, high] = SAND_DRIFT.reach;
  assert.ok(reaches.every((reach) => reach >= low - 1e-9 && reach <= high + 1e-9));
  assert.ok(Math.min(...reaches) < low + 0.2 && Math.max(...reaches) > high - 0.6);
  stations.forEach((station, index) => {
    const next = stations[index + 1];
    if (next && next.run === station.run) assert.ok(Math.abs(next.reach - station.reach) < 0.8);
  });
});

test('drift strips face up, stay flat on the road and break between runs', () => {
  const geometry = sandDriftGeometry(stations, 0.02);
  const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
  const rows = SAND_DRIFT.rows.length;
  assert.equal(positions.count, stations.length * rows);
  for (let i = 0; i < positions.count; i++) {
    assert.equal(positions.getY(i), Math.fround(0.02));
    assert.ok(normals.getY(i) > 0.99);
  }
  const runs = new Set(stations.map((station) => station.run)).size;
  const index = geometry.getIndex();
  assert.ok(index);
  assert.equal(index.count, (stations.length - runs) * (rows - 1) * 6);
});
