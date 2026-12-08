import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { nearestRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { bladeGeometry, bladeRow, planStopSigns, STOP_SIGNS, streetJunctions } from './stop-signs.ts';

const world = buildWorld(MALIBU);
const signs = planStopSigns(world);

test('every street approach to a junction gets a stop sign', () => {
  const approaches = world.roads.filter((road) => road.kind === 'street').flatMap((road) => streetJunctions(world, road).map((junction) => {
    const centre = road.samples[junction.index];
    assert.ok(centre);
    return [centre.s > junction.other.halfWidth + STOP_SIGNS.setback, centre.s < road.length - junction.other.halfWidth - STOP_SIGNS.setback].filter(Boolean).length;
  }));
  const total = approaches.reduce((sum, count) => sum + count, 0);
  assert.ok(signs.length <= total && signs.length >= total - 2);
  assert.ok(signs.length > 80);
});

test('stop signs stand on the right-hand sidewalk facing oncoming traffic', () => {
  for (const sign of signs) {
    const hit = nearestRoad(world.index, sign.x, sign.z, 30);
    assert.ok(hit);
    const sample = hit.road.samples[hit.index];
    assert.ok(sample);
    const faceX = Math.sin(sign.yaw), faceZ = Math.cos(sign.yaw);
    const headingX = -faceX, headingZ = -faceZ;
    const rightX = -headingZ, rightZ = headingX;
    assert.ok((sign.x - sample.x) * rightX + (sign.z - sample.z) * rightZ > hit.road.halfWidth);
  }
});

test('street blades name both roads at alternate corners', () => {
  const named = signs.filter((sign) => sign.blades.length);
  assert.ok(named.length >= signs.length / 3);
  for (const sign of named) {
    assert.equal(sign.blades.length, 2);
    const [own, cross] = sign.blades;
    assert.ok(own && cross && own[0] !== cross[0]);
  }
});

test('every town street name has a blade row', () => {
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street' || candidate.kind === 'highway')) assert.ok(bladeRow(road.name) >= 0, road.name);
  assert.equal(bladeRow('Latigo Canyon Road'), -1);
});

test('blade faces sample only their own row of the atlas', () => {
  const uv = bladeGeometry(3).getAttribute('uv');
  for (let i = 16; i < uv.count; i++) {
    assert.ok(uv.getY(i) >= (3 * STOP_SIGNS.bladeRow) / STOP_SIGNS.bladeAtlasHeight - 1e-9);
    assert.ok(uv.getY(i) <= (4 * STOP_SIGNS.bladeRow) / STOP_SIGNS.bladeAtlasHeight + 1e-9);
  }
});

test('stop sign assets ship with the build', () => {
  for (const url of [STOP_SIGNS.url, STOP_SIGNS.shadowUrl, STOP_SIGNS.bladesUrl]) assert.ok(existsSync(`public/${url}`), url);
});
