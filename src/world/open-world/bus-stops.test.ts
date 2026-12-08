import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { STREET_CROSSING, townCrossings } from '../../../sim/world/town.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { BUS_STOPS, busShadowGeometry, chunkParts, planBusStops, sidewalkHeight } from './bus-stops.ts';

const world = buildWorld(MALIBU);
const stops = planBusStops(world);

test('bus stops stand on town sidewalks, spread out and clear of crossings and lamps', () => {
  assert.ok(stops.length >= 8);
  for (const [index, stop] of stops.entries()) {
    for (const other of stops.slice(index + 1)) assert.ok(Math.hypot(other.shelter.x - stop.shelter.x, other.shelter.z - stop.shelter.z) >= BUS_STOPS.minSpacing);
    for (const crossing of townCrossings(world)) assert.ok(Math.hypot(crossing.x - stop.shelter.x, crossing.z - stop.shelter.z) >= BUS_STOPS.crossingClearance);
    for (const lamp of world.lampPosts) assert.ok(Math.hypot(lamp.x - stop.pole.x, lamp.z - stop.pole.z) >= BUS_STOPS.lampClearance);
  }
});

test('shelters open toward the road and the sign pole stands downstream facing traffic', () => {
  for (const { shelter, pole } of stops) {
    const openX = Math.sin(shelter.yaw), openZ = Math.cos(shelter.yaw);
    const toPoleX = pole.x - shelter.x, toPoleZ = pole.z - shelter.z;
    assert.ok(toPoleX * openX + toPoleZ * openZ > 1.5);
    const faceX = Math.sin(pole.yaw), faceZ = Math.cos(pole.yaw);
    assert.ok(faceX * toPoleX + faceZ * toPoleZ < -3);
  }
});

test('sidewalk height falls gently from the landing to the back of the walk', () => {
  assert.equal(sidewalkHeight(0.5), STREET_CROSSING.walkY);
  assert.ok(sidewalkHeight(BUS_STOPS.shelterFromCurb) <= sidewalkHeight(0.5));
  assert.ok(sidewalkHeight(4) <= sidewalkHeight(BUS_STOPS.shelterFromCurb));
  assert.ok(STREET_CROSSING.walkY - sidewalkHeight(4) < 0.03);
});

test('shadow strips and chunks keep every part', () => {
  for (let variant = 0; variant < BUS_STOPS.variants; variant++) {
    const uv = busShadowGeometry(variant).getAttribute('uv');
    for (let i = 0; i < uv.count; i++) assert.ok(uv.getX(i) >= variant / BUS_STOPS.variants - 1e-6 && uv.getX(i) <= (variant + 1) / BUS_STOPS.variants + 1e-6);
  }
  assert.equal(chunkParts(stops.map((stop) => stop.shelter)).flat().length, stops.length);
  for (const url of [BUS_STOPS.url, BUS_STOPS.shadowUrl, BUS_STOPS.grimeUrl]) assert.ok(existsSync(`public/${url}`));
});
