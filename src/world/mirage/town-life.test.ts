import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HOUSE_ROW } from './dress.ts';
import { DAY } from './sky.ts';
import { TOWN_BAYS } from './town-bays.ts';
import { balcony, balconyAt, frontOf, HUNG_LIGHT, LEDGE_LIGHT, roofOf, tank, TOWN_LIFE, washing } from './town-life.ts';
import { TOWN_SKIN } from './town-skin.ts';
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

test('a balcony has its floor at the foot of its window, not somewhere on the wall below it', () => {
  const [x, y] = balconyAt({ low: 1, high: 2, storey: 2, sill: 1.1 });
  assert.ok(x === 1.5 && Math.abs(y - (2 * TOWN_BAYS.storey + 1.1)) < 1e-9);
});

test('a balcony hangs on the wall with its railing in front and bars only on the railing', () => {
  const { wide, deep, slab, tall, brackets, colours } = TOWN_LIFE.balconies, made = balcony(), uv = made.getAttribute('uv'), colour = made.getAttribute('color'), position = made.getAttribute('position');
  made.computeBoundingBox();
  const box = made.boundingBox ?? new THREE.Box3();
  assert.ok(Math.abs(box.min.y + slab + brackets.tall) < 1e-6 && Math.abs(box.max.y - tall) < 1e-6 && Math.abs(box.min.z) < 1e-6 && Math.abs(box.max.z - deep) < 1e-6 && Math.abs(box.max.x - wide / 2) < 1e-6);
  assert.ok(position.count / 3 < 80);
  for (let i = 0; i < uv.count; i++) assert.equal(uv.getY(i) > 1.5, Math.abs(colour.getX(i) - colours.behind[0]) < 1e-6);
});

test('a balcony on a wall that faces away from the sun takes no sun on its sides, so no light leaks past the house', () => {
  const normal = balcony().getAttribute('normal'), across = Math.hypot(DAY.sun[0], DAY.sun[2]), way = new THREE.Vector3();
  let sides = 0;
  for (const turn of [-1, 0, 1].map((side) => side * Math.PI / 4)) for (let i = 0; i < normal.count; i++) {
    way.fromBufferAttribute(normal, i);
    if (way.y > 0 || way.z < 0) continue;
    assert.ok(way.dot(new THREE.Vector3(Math.sin(turn) * across, DAY.sun[1], -Math.cos(turn) * across)) <= 0, `corner ${i} looks to ${way.toArray().join(', ')}`);
    if (way.x !== 0) sides++;
  }
  assert.ok(sides > 0);
});

test('balconies and washing take the warm shade of the walls they hang on, by day only', () => {
  const { high } = TOWN_SKIN.light.filled;
  assert.ok(HUNG_LIGHT.includes(`* vec3(${high.join(', ')})`) && HUNG_LIGHT.includes('* (1.0 - uTurn) * (1.0 - uDusk));') && high[0] > high[2]);
  assert.ok(LEDGE_LIGHT.startsWith(`reflectedLight.directDiffuse *= mix(vec3(1.0), vec3(${TOWN_SKIN.light.sun.join(', ')}), (1.0 - uTurn) *`) && LEDGE_LIGHT.endsWith(HUNG_LIGHT));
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
