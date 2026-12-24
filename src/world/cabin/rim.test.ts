import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grasp, loosened, RIM, rimAt, type Grasp } from './rim.ts';

const DEGREE = Math.PI / 180, fresh = (): Grasp => ({ x: 0, y: 0, lean: 0, loose: 0 });

test('a hand at its place stays exactly where the model puts it', () => {
  for (const side of [1, -1] as const) for (const value of Object.values(grasp(side, 0, fresh()))) assert.ok(Math.abs(value) < 1e-12, `${value}`);
});

test('the rim is round above and flat below', () => {
  for (const angle of [0, 45, 90, 180]) assert.ok(Math.abs(Math.hypot(...rimAt(angle * DEGREE)) - RIM.radius) < 0.0003, `${angle}`);
  for (const angle of [-80, -90, -100]) assert.ok(Math.abs(rimAt(angle * DEGREE)[1] + RIM.flat) < 0.0025, `${angle}`);
});

test('a hand that slid round the rim still has it in its palm, also on the flat bottom', () => {
  for (const side of [1, -1] as const) for (let past = -170; past <= 170; past += 5) {
    const { x, y, lean } = grasp(side, past * DEGREE, fresh()), [restX, restY] = rimAt(RIM.rest), turned = past * DEGREE + lean;
    const palmX = side * restX * Math.cos(turned) - restY * Math.sin(turned) + x, palmY = side * restX * Math.sin(turned) + restY * Math.cos(turned) + y;
    const [rimX, rimY] = rimAt(RIM.rest + side * past * DEGREE);
    assert.ok(Math.hypot(palmX - side * rimX, palmY - rimY) < 1e-9, `${side} ${past}`);
  }
});

test('the hand lies along the flat bottom and does not lean on the round part', () => {
  const at = (angle: number): Grasp => grasp(1, angle * DEGREE - RIM.rest, fresh());
  assert.ok(Math.abs(at(-90).lean) < 0.5 * DEGREE);
  assert.ok(at(-75).lean < -10 * DEGREE && at(-105).lean > 10 * DEGREE);
  for (const angle of [-20, 0, 45, 90, 150]) assert.ok(Math.abs(at(angle).lean) < 0.5 * DEGREE, `${angle}`);
});

test('the grip loosens over each spoke, never at rest, and never in one step', () => {
  assert.equal(loosened(RIM.rest), 0);
  for (const spoke of [-10, -90, 180]) assert.ok(loosened(spoke * DEGREE) > RIM.loose * 0.99, `${spoke}`);
  for (const free of [30, 90, 140]) assert.equal(loosened(free * DEGREE), 0);
  for (let angle = -180; angle < 180; angle++) assert.ok(Math.abs(loosened((angle + 1) * DEGREE) - loosened(angle * DEGREE)) < 0.08, `${angle}`);
});

test('both hands are mirror images', () => {
  for (const past of [-100, -40, 25, 110]) {
    const right = grasp(1, past * DEGREE, fresh()), left = grasp(-1, -past * DEGREE, fresh());
    assert.ok(Math.abs(right.x + left.x) < 1e-12 && Math.abs(right.y - left.y) < 1e-12 && Math.abs(right.lean + left.lean) < 1e-12 && right.loose === left.loose);
  }
});
