import assert from 'node:assert/strict';
import { test } from 'node:test';
import { railOffset } from '../relief.ts';
import { buildTrack } from '../track.ts';
import { COURSE_METRES, COURSE_RELIEF, MIRAGE_COAST } from './course.ts';
import { createWays, SKY } from './sky-way.ts';
import { drivenTrack, SWELL, swellHeight, swellPhase, swellShare, swellSlope, swollen } from './swell.ts';
import { LEAD } from './world.ts';

const PACE = 62, EARTH = 9.81;

test('the bend curls up on the hill side only and lies flat at both ends', () => {
  assert.equal(swellShare(SWELL.from), 0);
  assert.equal(swellShare(SWELL.to), 0);
  assert.equal(swellShare((SWELL.full + SWELL.fades) / 2), 1);
  for (let station = 0; station < COURSE_METRES; station += 3) {
    assert.equal(swellHeight(station, SWELL.hinge), 0);
    assert.equal(swellHeight(station, -12), 0);
    assert.equal(swellHeight(station, SWELL.outer), swellHeight(station, 14));
  }
  const top = swellHeight(2440, SWELL.outer);
  assert.ok(top > 2.8 && top < 4, `${top}`);
  assert.ok(Math.atan(swellSlope(2440, SWELL.outer - 0.01)) * 180 / Math.PI < 27);
});

test('the slope is the slope of the height', () => {
  for (const station of [2310, 2380, 2440, 2520]) for (let lateral = -8; lateral < 10; lateral += 0.7) {
    const step = 0.001, across = (swellHeight(station, lateral + step) - swellHeight(station, lateral - step)) / (2 * step);
    assert.ok(Math.abs(across - swellSlope(station, lateral)) < 1e-3, `${station} ${lateral}`);
  }
});

test('the swell itself never throws a fast car off the road', () => {
  for (let station = SWELL.from; station < SWELL.to; station += 1) {
    const bend = swellHeight(station + 1, 9) - 2 * swellHeight(station, 9) + swellHeight(station - 1, 9);
    assert.ok(-bend * PACE * PACE < EARTH, `${station} ${-bend * PACE * PACE}`);
  }
});

test('the bend stands before the leading car reaches it and stays up until everybody is far away', () => {
  for (const ahead of [0, 80, LEAD.reach]) for (let station = 2000; station < SWELL.to - 50; station += 1) {
    const lead = station + ahead + 40;
    if (lead > SWELL.from && lead < SWELL.to) assert.equal(swellPhase(station, ahead, lead, SWELL.later), 1, `${station} with ${ahead} ahead`);
  }
  assert.equal(swellPhase(2050, 0, SWELL.from), 0);
  assert.equal(swellPhase(COURSE_METRES - 1, 0, SWELL.to), 1);
  assert.equal(swellPhase(0, 0, SWELL.to), 1);
  assert.equal(swellPhase(SWELL.stands, 0, SWELL.to), 0);
});

test('both ways share the bend, its wall and its lean', () => {
  const plain = buildTrack(MIRAGE_COAST), road = swollen(plain), { bridge, sky } = createWays(road);
  assert.equal(plain.relief, COURSE_RELIEF);
  for (const { track, fromMain } of [bridge, sky]) {
    const { relief } = track;
    assert.ok(relief);
    const along = fromMain(2440);
    assert.ok(Math.abs(relief.height(along, 8, 0) - (plain.relief?.height(2440, 8, 0) ?? 0) - swellHeight(2440, 8)) < 0.01);
    assert.ok(Math.abs(railOffset(track, relief, along, 1) - SWELL.rail.offset) < 0.01);
    assert.equal(railOffset(track, relief, along, -1), 12.4);
    assert.ok((relief.bank?.(along, 6) ?? 0) > 0.2);
    assert.equal(relief.bank?.(fromMain(2000), 6), 0);
  }
  const { track } = bridge;
  assert.ok(track.relief);
  assert.equal(railOffset(track, track.relief, 1500, 1), 8.8);
  assert.equal(railOffset(track, track.relief, 1500, -1), 8.8);
  assert.ok(railOffset(track, track.relief, bridge.fromMain(SKY.parts + 20), 1) < 8.8);
});

test('the road the car drives on is the one with the raised bend, and no other course has one', () => {
  const driven = drivenTrack(MIRAGE_COAST).relief, plain = drivenTrack({ ...MIRAGE_COAST }).relief;
  assert.ok(driven && plain);
  assert.ok(driven.height(2440, 8, 0) - plain.height(2440, 8, 0) > 1);
  assert.ok((driven.bank?.(2440, 6) ?? 0) > 0.2 && !plain.bank);
});
