import assert from 'node:assert/strict';
import test from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt } from '../../../sim/world/world.ts';
import { facesUp, ROAD_SHOULDERS, shoulderGeometry, shoulderStrips } from './road-shoulders.ts';

const world = buildWorld(MALIBU);
const strips = shoulderStrips(world);
const sections = strips.flat();
const widest = ROAD_SHOULDERS.width.highway * (1 + ROAD_SHOULDERS.widthSwing) + ROAD_SHOULDERS.tuck;
const narrowest = ROAD_SHOULDERS.width.canyon * (1 - ROAD_SHOULDERS.widthSwing) + ROAD_SHOULDERS.tuck;

test('shoulders line both the highway and the canyon road', () => {
  assert.ok(strips.length > 10);
  assert.ok(sections.length > 1000);
  const highway = world.roads.find((road) => road.kind === 'highway');
  const canyon = world.roads.find((road) => road.kind === 'canyon');
  assert.ok(highway && canyon);
  const near = (x: number, z: number, reach: number) => sections.some((section) => Math.hypot(section.ix - x, section.iz - z) < reach);
  assert.ok(canyon.samples.some((sample) => near(sample.x, sample.z, canyon.halfWidth + 1)));
  assert.ok(highway.samples.some((sample) => near(sample.x, sample.z, highway.halfWidth + 1)));
});

test('shoulder widths stay inside the swing range', () => {
  for (const section of sections) {
    const width = Math.hypot(section.ox - section.ix, section.oz - section.iz);
    assert.ok(width >= narrowest - 1e-6 && width <= widest + 1e-6, `width ${width}`);
  }
});

test('shoulder outer edges stay off other roads, lots and sand', () => {
  for (const section of sections) {
    const hit = onAnyRoad(world.index, section.ox, section.oz);
    assert.ok(hit === null || hit.kind === 'highway' || hit.kind === 'canyon');
    assert.ok(!world.blocks.some((block) => section.ox > block.minX && section.ox < block.maxX && section.oz > block.minZ && section.oz < block.maxZ));
    assert.ok(section.oz < sandStartAt(world, section.ox));
  }
});

test('every shoulder triangle faces up', () => {
  const geometry = shoulderGeometry(strips);
  const index = geometry.getIndex();
  const position = geometry.getAttribute('position');
  assert.ok(index);
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const ux = position.getX(b) - position.getX(a), uz = position.getZ(b) - position.getZ(a);
    const vx = position.getX(c) - position.getX(a), vz = position.getZ(c) - position.getZ(a);
    assert.ok(uz * vx - ux * vz >= 0);
  }
});

test('winding flips when the outer edge sits on the other side', () => {
  const left = { ix: 0, iz: 0, ox: 0, oz: 2 };
  const right = { ix: 0, iz: 0, ox: 0, oz: -2 };
  assert.notEqual(facesUp(left, { ix: 2, iz: 0, ox: 2, oz: 2 }), facesUp(right, { ix: 2, iz: 0, ox: 2, oz: -2 }));
});
