import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { clashOf, shutterHues, TOWN_PAINT, washAt, washed, washHouses, type Quarter, type Spot } from './town-paint.ts';
import { TOWN_SKIN } from './town-skin.ts';

const ROWS = 40, STEP = 12, HARSH = 0.17, GOLDEN = 0.6180339887, count = ROWS * ROWS;
const places = Array.from({ length: count }, (_, row): Spot => [(row % ROWS) * STEP, Math.floor(row / ROWS) * STEP]), seeds = Array.from({ length: count }, (_, row) => (row * GOLDEN * 0.731) % 1);
const luma = ({ r, g, b }: THREE.Color): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test('houses beside each other never wear the same wash', () => {
  const washes = washHouses(places, seeds);
  washes.forEach((wash, row) => {
    if (row % ROWS > 0) assert.notEqual(washes[row - 1], wash, `house ${row} repeats the house beside it`);
    if (row >= ROWS) assert.notEqual(washes[row - ROWS], wash, `house ${row} repeats the house behind it`);
  });
});

test('houses beside each other never wear shutters of the same colour, and every colour is used', () => {
  const { steps, colours } = TOWN_SKIN.shutters, hues = shutterHues(places, seeds, colours.length);
  hues.forEach((hue, row) => {
    if (row % ROWS > 0) assert.notEqual(hues[row - 1], hue, `house ${row} repeats the shutters beside it`);
    if (row >= ROWS) assert.notEqual(hues[row - ROWS], hue, `house ${row} repeats the shutters behind it`);
  });
  assert.equal(new Set(hues).size, colours.length);
  assert.ok((colours.length - 1) / steps < 0.5);
});

test('every wash of a quarter is somewhere in it, and none takes it over', () => {
  for (const quarter of ['hill', 'quay', 'street'] as const) {
    const washes = washHouses(places, seeds, [], places.map(() => quarter));
    for (const [wash, { name, [quarter]: wanted }] of TOWN_PAINT.washes.entries()) {
      const share = washes.filter((other) => other === wash).length / count;
      assert.ok(wanted > 0 ? share > 0 && share < 0.3 : share === 0, `${name} has ${(share * 100).toFixed(1)}% of the ${quarter}`);
    }
  }
});

test('the hill and the houses at the water wear one calm family of colours, and a loud wall is rare', () => {
  const strength = (wash: number): number => {
    const colour = TOWN_PAINT.washes[wash]?.colour ?? [1, 1, 1];
    return 1 - Math.min(...colour) / Math.max(...colour);
  }, [hill = 0, quay = 0] = (['hill', 'quay'] as const).map((quarter: Quarter) => {
    const washes = washHouses(places, seeds, [], places.map(() => quarter)), loud = washes.filter((wash) => strength(wash) > 0.6).length / count;
    assert.ok(loud > 0 && loud < 0.08, `${(loud * 100).toFixed(1)}% of the ${quarter} is loud`);
    return washes.reduce((sum, wash) => sum + strength(wash), 0) / count;
  });
  assert.ok(hill > 0.3 && quay < 0.5 && Math.abs(quay - hill) < 0.06, `${quay} against ${hill}`);
  for (const { name, colour: [red, green, blue] } of TOWN_PAINT.washes) assert.ok(red > blue && (red > green || name === 'sage'), `${name} is a cold colour`);
});

test('a wall is seldom far lighter or darker than the walls beside it', () => {
  const light = washHouses(places, seeds).map((wash) => {
    const [red = 0, green = 0, blue = 0] = TOWN_PAINT.washes[wash]?.colour ?? [];
    return luma(new THREE.Color().setRGB(red, green, blue));
  });
  const steps = light.flatMap((own, row) => (row % ROWS > 0 ? [Math.abs(own - (light[row - 1] ?? own))] : [])), harsh = steps.filter((step) => step > HARSH).length / steps.length;
  assert.ok(harsh < 0.25, `${(harsh * 100).toFixed(0)}% of the neighbours stand out`);
});

test('the washes reach from chalk white to dark brick without glowing', () => {
  const colours = TOWN_PAINT.washes.flatMap((_, wash) => seeds.slice(0, 40).map((seed) => washed(wash, new THREE.Color('#f2c9a8'), seed)));
  for (const colour of colours) assert.ok(Math.max(colour.r, colour.g, colour.b) <= 1);
  assert.ok(Math.max(...colours.map(luma)) > Math.min(...colours.map(luma)) * 3.5);
});

test('the sun takes a little of the colour out of every wash and none of its light', () => {
  const rosso = TOWN_PAINT.washes.findIndex(({ name }) => name === 'rosso'), { colour: [red, green, blue] } = TOWN_PAINT.washes[rosso] ?? TOWN_PAINT.washes[0], fresh = new THREE.Color().setRGB(red, green, blue), worn = washed(rosso, fresh, 0.37), spread = ({ r, g, b }: THREE.Color): number => (Math.max(r, g, b) - Math.min(r, g, b)) / luma(new THREE.Color().setRGB(r, g, b));
  assert.ok(spread(worn) < spread(fresh) * 0.95 && spread(worn) > spread(fresh) * 0.8);
  assert.ok(TOWN_PAINT.calm > 0 && TOWN_PAINT.calm < 0.2);
});

test('a town washed twice looks the same twice', () => {
  assert.deepEqual(washHouses(places, seeds), washHouses(places, seeds));
  assert.deepEqual(washed(3, new THREE.Color('#e4b3a9'), 0.37).toArray(), washed(3, new THREE.Color('#e4b3a9'), 0.37).toArray());
});

test('a pick walks through all washes, and a pale wall beside a dark one clashes less than two equal ones', () => {
  assert.equal(washAt(0), 0);
  assert.equal(washAt(0.9999), TOWN_PAINT.washes.length - 1);
  assert.equal(clashOf(2, 2), TOWN_PAINT.clash.same);
  assert.equal(clashOf(0, 1), 0);
  assert.equal(clashOf(0, TOWN_PAINT.washes.findIndex(({ name }) => name === 'brick')), TOWN_PAINT.clash.apart);
  assert.ok(TOWN_PAINT.clash.apart > 0 && TOWN_PAINT.clash.apart < TOWN_PAINT.clash.same);
});

test('a church only wears a light wash', () => {
  const churches = places.map((_, row) => row % 7 === 0), washes = washHouses(places, seeds, churches);
  washes.forEach((wash, row) => {
    const [red = 0, green = 0, blue = 0] = TOWN_PAINT.washes[wash]?.colour ?? [];
    if (churches[row]) assert.ok(luma(new THREE.Color().setRGB(red, green, blue)) >= TOWN_PAINT.light, `church ${row} is ${TOWN_PAINT.washes[wash]?.name}`);
  });
});
