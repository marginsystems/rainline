import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HOUSE_ROW } from './dress.ts';
import { frontOf, roofOf, tank, TOWN_LIFE, washing } from './town-life.ts';
import { loneHouses } from './town.ts';

const house = new THREE.BoxGeometry(8, 12, 6).translate(0, 6, 0);

test('the roof and front of a house are found where they stand', () => {
  assert.ok(Math.abs(roofOf(house)(1, 1) - 12) < 1e-6);
  assert.ok(Math.abs(frontOf(house)(1, 5) - 3) < 1e-6);
  assert.ok(!Number.isFinite(roofOf(house)(9, 1)));
  assert.ok(!Number.isFinite(frontOf(house)(1, 14)));
});

test('washing hangs under its line and stays on it', () => {
  const cloths = washing(3);
  cloths.computeBoundingBox();
  const box = cloths.boundingBox ?? new THREE.Box3();
  assert.ok(box.max.y <= 0.001 && box.min.y < -TOWN_LIFE.laundry.drop[0]);
  assert.ok(box.max.x <= TOWN_LIFE.laundry.wide / 2 + 0.01 && box.min.x >= -TOWN_LIFE.laundry.wide / 2);
});

test('a water tank stands on its feet', () => {
  const vat = tank();
  vat.computeBoundingBox();
  assert.ok(Math.abs((vat.boundingBox?.min.y ?? 0) - TOWN_LIFE.tanks.foot) < 1e-6);
});

test('a house far from every other is lone, a street is not', () => {
  const wide = Object.keys(HOUSE_ROW).length, places = [[0, 0], [9, 0], [18, 0], [9, 9], [400, 0]], houses = new Float32Array(places.length * wide);
  places.forEach(([x = 0, z = 0], row) => {
    houses[row * wide + HOUSE_ROW.x] = x;
    houses[row * wide + HOUSE_ROW.z] = z;
  });
  assert.deepEqual(loneHouses(houses), [false, false, false, false, true]);
});

test('washing is faded by day, never a row of pure colours', () => {
  const { colours, day, keep } = TOWN_LIFE.laundry;
  for (const colour of colours) {
    const luma = colour[0] * 0.2126 + colour[1] * 0.7152 + colour[2] * 0.0722, seen = colour.map((part, i) => (luma + (part - luma) * keep) * (day[i] ?? 0));
    assert.ok(Math.max(...seen) < 0.46 && Math.min(...seen) > Math.max(...seen) * 0.35, seen.join());
  }
});
