import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt, shoreAt } from '../../../sim/world/world.ts';
import { sandSurfaceHeight } from './kelp-wrack.ts';
import { planTyreTracks, TYRE_TRACKS, tyreTrackGeometry } from './tyre-tracks.ts';

const world = buildWorld(MALIBU);
const passes = planTyreTracks(world);

test('truck passes run along the dry beach, clear of roads and the swash', () => {
  assert.ok(passes.length >= TYRE_TRACKS.passes / 2);
  for (const pass of passes) {
    assert.ok(pass.points.length > TYRE_TRACKS.fadeMetres * 2);
    assert.ok(pass.strength >= TYRE_TRACKS.strength[0] && pass.strength <= TYRE_TRACKS.strength[1]);
    for (const point of pass.points) {
      assert.ok(point.z < shoreAt(world.map, point.x) - TYRE_TRACKS.swash);
      assert.ok(point.z > sandStartAt(world, point.x) + TYRE_TRACKS.verge);
      assert.equal(onAnyRoad(world.index, point.x, point.z, TYRE_TRACKS.roadMargin), null);
      assert.ok(Math.abs(Math.hypot(point.tx, point.tz) - 1) < 1e-9);
    }
  }
});

test('each pass fades in and out instead of starting abruptly', () => {
  for (const pass of passes) {
    assert.equal(pass.points[0]?.fade, 0);
    assert.equal(pass.points.at(-1)?.fade, 0);
    assert.ok(pass.points.some((point) => point.fade === 1));
  }
});

test('two ruts per pass lie on the sand and tile the rut texture along their length', () => {
  const geometry = tyreTrackGeometry(world, passes);
  const positions = geometry.getAttribute('position'), uvs = geometry.getAttribute('uv');
  const points = passes.reduce((total, pass) => total + pass.points.length, 0);
  assert.equal(positions.count, points * 2 * TYRE_TRACKS.rows);
  for (let i = 0; i < positions.count; i += 7) {
    const ground = sandSurfaceHeight(world, positions.getX(i), positions.getZ(i));
    assert.ok(Math.abs(positions.getY(i) - ground - TYRE_TRACKS.lift) < 1e-3);
    assert.ok(uvs.getX(i) >= 0 && uvs.getX(i) <= 1);
  }
  assert.ok(existsSync(`public/${TYRE_TRACKS.url}`));
});
