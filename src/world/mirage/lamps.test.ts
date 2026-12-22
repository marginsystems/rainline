import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATION } from '../../../sim/mirage/course.ts';
import { lampNear } from './lamps.ts';

test('two lamps hand over without a step in brightness', () => {
  const total = (station: number): number => lampNear(station, 0).power + lampNear(station, 1).power;
  for (let station = 420; station < 1340; station += 0.5) assert.ok(Math.abs(total(station + 0.5) - total(station)) < 9, `${station}`);
});

test('a lamp is dark before it takes over the next place', () => {
  for (let station = 860; station < 1200; station += 0.25) {
    const now = lampNear(station, 0), next = lampNear(station + 0.25, 0);
    if (now.station !== next.station) assert.ok(now.power < 2, `${station} ${now.power}`);
  }
});

test('daylight needs no lamps', () => {
  assert.equal(lampNear(150, 0).power, 0);
  assert.equal(lampNear((STATION.roofTo + 300), 0).power, 0);
});
