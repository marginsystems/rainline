import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { roadIndexAt, roadSample } from '../../../sim/world/roads.ts';
import { STREET_CROSSING, TOWN } from '../../../sim/world/town.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { garageApron, garageApronDistance, garageWall, STREET_EDGE, streetEdgeProfile, streetPavement } from './town-curbs.ts';

const world = buildWorld(MALIBU);

test('curbs share a rolling edge with the sidewalk and start under the asphalt', () => {
  const road = world.roads.find(({ id }) => id === 'avenue-0');
  assert.ok(road);
  const y = 0.004;
  const { curb, walk } = streetEdgeProfile(road, 100, y, [], [], []);
  assert.ok((curb[0]?.[1] ?? 0) < y);
  assert.ok((curb[1]?.[1] ?? 0) > y);
  assert.deepEqual(curb.at(-1)?.slice(0, 2), walk[0]?.slice(0, 2));
  assert.equal(walk.at(-1)?.[1], STREET_EDGE.gradeY);
  for (const side of [-1, 1]) {
    const { curb: profile, walk: sidewalk } = streetPavement(road, side, y, [], [], []);
    assert.ok(profile.getAttribute('normal').getY(2) > 0);
    assert.ok(sidewalk.getAttribute('normal').getY(0) > 0.95);
  }
});

test('driveway and crossing drops feather along the curb and meet their landing elevations', () => {
  const road = world.roads.find(({ id }) => id === 'avenue-0');
  assert.ok(road);
  const at = 300, y = 0.004;
  const drives = [[at, STREET_EDGE.driveHalfWidth]] as const;
  const mouth = streetEdgeProfile(road, at, y, [], [], drives);
  const taper = streetEdgeProfile(road, at + STREET_EDGE.driveHalfWidth + STREET_EDGE.driveTaper / 2, y, [], [], drives);
  const raised = streetEdgeProfile(road, at + STREET_EDGE.driveHalfWidth + STREET_EDGE.driveTaper, y, [], [], drives);
  assert.equal(mouth.walk.at(-1)?.[1], STREET_EDGE.apronY);
  assert.equal(raised.curb.at(-1)?.[1], TOWN.curbHeight);
  assert.ok((taper.curb.at(-1)?.[1] ?? 0) > y + STREET_EDGE.loweredLip && (taper.curb.at(-1)?.[1] ?? 1) < TOWN.curbHeight);
  const crossing = streetEdgeProfile(road, 315, y, [], [[315, STREET_CROSSING.halfWidth]], []);
  assert.ok(Math.abs((crossing.walk[1]?.[1] ?? 0) - STREET_CROSSING.landingY) < 1e-6);
  assert.equal(crossing.walk[2]?.[1], STREET_CROSSING.walkY);
});

test('garage paving and grass clearing share the footprint and reach the correct sidewalk', () => {
  for (const garage of world.garages) {
    const spec = world.map.garages.find(({ id }) => id === garage.id);
    const road = world.roads.find(({ id }) => id === spec?.road);
    assert.ok(road && spec);
    const at = roadSample(road, roadIndexAt(road, spec.at)).s;
    const geometry = garageApron(garage, road, at, spec.side);
    const position = geometry.getAttribute('position');
    assert.ok(geometry.getAttribute('normal').getY(5) > 0.95);
    assert.equal(garageApronDistance(garage, garage.x, garage.z), 0);
    const face = garageWall(garage);
    for (let i = 0; i < 4; i++) {
      const gap = (position.getX(i) - face.x) * Math.sin(face.yaw) + (position.getZ(i) - face.z) * Math.cos(face.yaw);
      assert.ok(Math.abs(gap + STREET_EDGE.apronWallOverlap) < 0.001, garage.id);
    }
    for (const i of [1, 2]) assert.ok(Math.abs(position.getY(i) - STREET_EDGE.apronY) < 1e-6, garage.id);
    for (let i = 8; i < position.count; i++) assert.ok(Math.abs(position.getY(i) - STREET_EDGE.apronY) < 1e-6);
    assert.ok(garageApronDistance(garage, garage.x + Math.cos(garage.yaw) * 12, garage.z - Math.sin(garage.yaw) * 12) > 6);
  }
});

test('precast curb sections form separate beveled ends and retain the shared sidewalk height', () => {
  const road = world.roads.find(item => item.id === 'avenue-0');
  assert.ok(road);
  const { curb } = streetPavement(road, 1, 0.004, [], [], [[30, STREET_EDGE.driveHalfWidth]]);
  const positions = curb.getAttribute('position'), uvs = curb.getAttribute('uv'), colors = curb.getAttribute('color');
  const stride = streetEdgeProfile(road, 0, 0.004, [], [], []).curb.length;
  let joints = 0;
  for (let i = stride; i < positions.count - stride; i += stride) {
    if (uvs.getY(i) !== uvs.getY(i - stride)) continue;
    joints++;
    assert.ok(positions.getY(i + 3) < positions.getY(i + stride + 3));
    assert.ok(Math.abs(positions.getY(i + stride - 1) - positions.getY(i - 1)) < 1e-6);
    assert.ok(colors.getX(i + 2) < colors.getX(i + stride + 2));
  }
  assert.ok(joints > 100);
});
