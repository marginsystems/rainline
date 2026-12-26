import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshoptSimplifier } from 'meshoptimizer';
import type { Skin } from './craft-cut.ts';
import { besideDoor, borderOf, joinedTo, refined, TAUT, tautSkin, thinnedSkin, welded } from './craft-taut.ts';

await MeshoptSimplifier.ready;

type Spot = readonly [number, number, number];
const STEP = 0.08, SIZE = 7, SHAKEN = 0.12, everywhere = (): boolean => true;
const at = (list: ArrayLike<number>, i: number): Spot => [list[i * 3] ?? 0, list[i * 3 + 1] ?? 0, list[i * 3 + 2] ?? 0];
const unit = ([x, y, z]: Spot): Spot => {
  const size = Math.hypot(x, y, z);
  return [x / size, y / size, z / size];
};
const turn = (a: Spot, b: Spot): number => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI;
const bowed = (y: number, z: number): Spot => unit([1, (y - 0.8) * 0.8, (z + 1.4) * 0.5]);

function plate(from: Spot, shaken: number): Skin {
  const place: number[] = [], way: number[] = [], index: number[] = [];
  for (let row = 0; row < SIZE; row++) for (let column = 0; column < SIZE; column++) {
    const y = from[1] + row * STEP, z = from[2] + column * STEP, inside = row > 0 && column > 0 && row < SIZE - 1 && column < SIZE - 1, off = inside ? shaken * ((row * 3 + column * 5) % 4 - 1.5) : 0, [nx, ny, nz] = bowed(y, z), corner = row * SIZE + column;
    place.push(from[0], y, z);
    way.push(...unit([nx, ny + off, nz - off]));
    if (row < SIZE - 1 && column < SIZE - 1) index.push(corner, corner + SIZE, corner + 1, corner + 1, corner + SIZE, corner + SIZE + 1);
  }
  return { finish: 'Paint', place, way, shade: new Array<number>(SIZE * SIZE).fill(1), index };
}

const wide = (SIZE - 1) * STEP, FENDER: Spot = [1, 0.6, -1.7], fender = plate(FENDER, SHAKEN), beside = plate([1, 0.6, -1.7 + wide], 0);
const areaOf = (place: ArrayLike<number>, index: ArrayLike<number>): number => {
  let sum = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [at(place, index[i] ?? 0), at(place, index[i + 1] ?? 0), at(place, index[i + 2] ?? 0)];
    sum += Math.abs((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])) / 2;
  }
  return sum;
};

test('one skin is made of two that touch, but not across a hard edge', () => {
  assert.equal(welded([fender, beside], everywhere).shade.length, SIZE * (SIZE * 2 - 1));
  const flange = { ...beside, way: Array.from(beside.way, (_, i) => (i % 3 === 1 ? 1 : 0)) };
  assert.equal(welded([fender, flange], everywhere).shade.length, SIZE * SIZE * 2);
});

test('no edge stays longer than asked for and nothing tears open', () => {
  const whole = welded([fender], everywhere), rim = borderOf(whole.corners).length, { place, corners } = refined(whole);
  for (let i = 0; i < corners.length; i++) {
    const a = at(place, corners[i] ?? 0), b = at(place, corners[i - i % 3 + (i + 1) % 3] ?? 0);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= TAUT.edge + 1e-9);
  }
  assert.ok(Math.abs(areaOf(place, corners) - wide * wide) < 1e-9);
  const border = borderOf(corners);
  assert.ok(border.length >= rim * 2);
  for (const [a] of border) assert.ok([at(place, a)[1] - 0.6, 0.6 + wide - at(place, a)[1], at(place, a)[2] + 1.7, -1.7 + wide - at(place, a)[2]].some((far) => Math.abs(far) < 1e-9));
});

test('only the side where the body goes on is held to the body', () => {
  const cloth = refined(welded([fender], everywhere)), joined = joinedTo(cloth, borderOf(cloth.corners), [beside], everywhere);
  assert.ok(joined.size > SIZE);
  for (const [id, way] of joined) {
    const spot = at(cloth.place, id);
    assert.ok(Math.abs(spot[2] - (FENDER[2] + wide)) < 1e-9);
    assert.ok(turn(way, bowed(spot[1], spot[2])) < 1);
  }
});

test('a dented fender becomes one smooth sweep that runs on into the body', () => {
  const { place, way, was, share, index } = tautSkin([fender], { around: [beside] }), worst = (ways: ArrayLike<number>): number => Math.max(...index.map((id) => turn(at(ways, id), bowed(at(place, id)[1], at(place, id)[2]))));
  assert.ok(worst(was) > 8, `${worst(was)}`);
  assert.ok(worst(way) < worst(was) / 2, `${worst(way)} of ${worst(was)}`);
  let sharpest = 0, before = 0;
  for (let i = 0; i < index.length; i++) {
    const a = index[i] ?? 0, b = index[i - i % 3 + (i + 1) % 3] ?? 0;
    sharpest = Math.max(sharpest, turn(at(way, a), at(way, b)));
    before = Math.max(before, turn(at(was, a), at(was, b)));
  }
  assert.ok(sharpest < before / 2, `${sharpest} of ${before}`);
  for (const id of new Set(index)) if (Math.abs(at(place, id)[2] - (FENDER[2] + wide)) < 1e-9 && at(place, id)[1] > 0.62 && at(place, id)[1] < 0.6 + wide - 0.02) assert.ok(turn(at(way, id), bowed(at(place, id)[1], at(place, id)[2])) < 1.2, `${at(place, id)}`);
  assert.ok(share.every((value) => value === 1));
});

test('the skin behind the door of the sill keeps the look of the body', () => {
  const { behind, above, soft } = TAUT.door, low = plate([1, above - wide, behind + 0.01], SHAKEN), across = plate([1, above - wide / 2, behind - wide / 2], SHAKEN);
  assert.equal(tautSkin([low], { share: besideDoor }).index.length, 0);
  const { place, share } = tautSkin([across], { share: besideDoor });
  share.forEach((value, i) => {
    const [, y, z] = at(place, i);
    if (z > behind && y < above) assert.equal(value, 0);
    if (z < behind - soft || y > above + soft) assert.equal(value, 1);
  });
});

test('a skin with fewer faces keeps its outline and its sweep', () => {
  const whole = tautSkin([fender], { around: [beside] }), few = Math.round(whole.index.length / 3 / 4), thin = thinnedSkin(whole, few);
  assert.ok(thin.index.length / 3 <= few && thin.index.length > 0);
  assert.ok(Math.abs(areaOf(thin.place, thin.index) - wide * wide) < wide * wide * 0.02);
  for (let i = 0; i < thin.index.length; i++) assert.ok(turn(at(thin.way, thin.index[i] ?? 0), at(thin.way, thin.index[i - i % 3 + (i + 1) % 3] ?? 0)) < 12);
});
