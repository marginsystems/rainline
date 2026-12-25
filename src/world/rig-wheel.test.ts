import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RigName } from './rig-dress.ts';
import { RIG_WHEEL, RIG_WHEEL_GLSL, rigWheelRows, roundShare } from './rig-wheel.ts';
import { STREET_CAR } from './street-car.ts';

const NAMES: readonly RigName[] = ['truck', 'van', 'bus'];
const { kinds, hole, nut, seat, rim, gutter, flange, hubs, lip } = RIG_WHEEL;

test('the shader text holds no whole numbers and nothing undefined', () => {
  const text = RIG_WHEEL_GLSL.replace(/uWheel\[\d\]/g, '');
  assert.doesNotMatch(text, /NaN|undefined|Infinity/);
  assert.doesNotMatch(text, /(?<![\w.])\d+(?![\w.])/);
});

test('nuts and holes sit clear of each other and inside the rim', () => {
  for (const name of NAMES) {
    const { holes, nuts, cap, bolts, slots } = kinds[name];
    assert.ok(holes * hole[0] * 2 < Math.PI * 2 * (slots - hole[1]), `${name} holes`);
    assert.ok(nuts * nut[0] * seat * 2 < Math.PI * 2 * (bolts - nut[1] * seat), `${name} nuts`);
    assert.ok(cap < bolts - nut[1] && bolts + nut[1] < flange.at + flange.wide && flange.at < slots - hole[1] && slots + hole[1] < gutter.at && gutter.at < lip.from + gutter.wide && lip.to < rim, name);
  }
});

test('a wheel that turns too fast to see keeps the tone of its holes', () => {
  const { holes, slots } = kinds.truck, steps = 20000, q = slots + hole[1] * 0.4;
  let covered = 0;
  for (let i = 0; i < steps; i++) {
    const arc = ((i / steps * holes) % 1 - 0.5) * Math.PI * 2 / holes * q;
    if (Math.hypot(arc / hole[0], 0.4) < 1) covered += 1;
  }
  assert.ok(Math.abs(covered / steps - roundShare(q, holes, slots, hole)) < 0.002);
  assert.equal(roundShare(0, holes, slots, hole), 0);
});

test('every wheel blurs in the steps the street cars use, and knows where it stands', () => {
  assert.equal(RIG_WHEEL.steps, STREET_CAR.wheel.steps);
  for (const name of NAMES) {
    const [radius, front, rear] = hubs[name];
    assert.ok(radius > 0.3 && radius < 0.5 && front > 1 && rear < -1);
    assert.deepEqual(rigWheelRows(name).map((row) => row.toArray()), [[kinds[name].holes, kinds[name].nuts, kinds[name].cap, kinds[name].bolts], [kinds[name].slots, kinds[name].front, kinds[name].rear, kinds[name].tone]]);
  }
});
