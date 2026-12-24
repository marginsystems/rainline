import assert from 'node:assert/strict';
import { test } from 'node:test';
import type * as THREE from 'three';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { LAUNCH_DAY } from './festa-plan.ts';
import { canopy, chair, layby, laybyAt, planFurniture, telescope, VISITORS, visitorCloth, type GuestCar } from './festa-visitors.ts';
import { coarseLocator } from './ground-plan.ts';

const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), LENGTH: Readonly<Record<GuestCar, number>> = { lido: 4.3, van: 4.9, 'corte-estate': 4.8 };
const seats: readonly (readonly [station: number, lateral: number])[] = [...VISITORS.chairs, ...VISITORS.tables].map(([station, lateral]) => [station, lateral]);
const lateralOf = (x: number, z: number): number => {
  const road = frameAlong(track, locate(x, z).station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return (x - road.x) * road.nx + (z - road.z) * road.nz;
};
const lowest = (pieces: readonly THREE.BufferGeometry[]): number => Math.min(...pieces.map((piece) => {
  piece.computeBoundingBox();
  return piece.boundingBox?.min.y ?? 9;
}));

test('the gravel, the chairs and the parasols stay outside the rail', () => {
  for (const piece of [layby(track), ...planFurniture(track), ...visitorCloth(track)]) {
    const at = piece.getAttribute('position');
    for (let i = 0; i < at.count; i++) assert.ok(lateralOf(at.getX(i), at.getZ(i)) < -WIDTH.wall - 0.4);
  }
});

test('the gravel is level where the guests stand and falls away behind them', () => {
  assert.ok(Math.abs(laybyAt(-14.9) + 0.11) < 1e-9 && Math.abs(laybyAt(-14.25) + 0.105) < 1e-9);
  assert.ok(laybyAt(-13.7) - laybyAt(-16.2) < 0.06 && laybyAt(-18.8) < -3);
  assert.ok(Math.abs(laybyAt(-12) + 0.74) < 1e-9 && Math.abs(laybyAt(-30) + 3.4) < 1e-9);
});

test('chairs and the telescope stand on their feet', () => {
  assert.ok(Math.abs(lowest(chair(0))) < 0.02 && Math.abs(lowest(telescope())) < 0.02);
});

test('nobody sits in a car or on somebody else', () => {
  const { from, to, lateral: [near, far] } = LAUNCH_DAY.lookout, { cars, boxes, glass } = VISITORS, things = [...seats, ...boxes.map(([station, lateral]) => [station, lateral] as const), [glass[0], glass[1]] as const];
  for (const { model, station, lateral } of cars) {
    assert.ok(station - LENGTH[model] / 2 > from && station + LENGTH[model] / 2 < to && lateral < near && lateral > far);
    for (const [at] of things) assert.ok(Math.abs(at - station) > LENGTH[model] / 2 + 0.4, `${model} at ${station} and ${at}`);
  }
  cars.forEach((a, i) => { for (const b of cars.slice(i + 1)) assert.ok(b.station - a.station > (LENGTH[a.model] + LENGTH[b.model]) / 2 + 1); });
  seats.forEach((a, i) => { for (const b of seats.slice(i + 1)) assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.9, `${a.join()} and ${b.join()}`); });
});

test('a parasol is still at its top and loose at its rim', () => {
  const cloth = canopy(0), at = cloth.getAttribute('position'), free = cloth.getAttribute('aFree');
  for (let i = 0; i < at.count; i++) {
    if (at.getY(i) > VISITORS.parasol.high - 0.01) assert.equal(free.getX(i), 0);
    if (at.getY(i) < VISITORS.parasol.rim - 0.1) assert.ok(free.getX(i) > 0.05);
  }
});
