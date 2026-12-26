import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLOAT } from '../../sim/mirage/craft.ts';
import { SPRAY_SOURCES, THROW, THROW_GLSL, type SpraySource } from './spray-shape.ts';

const DT = 0.002;

function flight(up: number, drag: number): { readonly high: number; readonly lasts: number } {
  let y = 0.001, speed = up, high = 0, lasts = 0;
  while (y > 0) {
    speed -= (THROW.gravity + drag * speed) * DT;
    y += speed * DT;
    high = Math.max(high, y);
    lasts += DT;
  }
  return { high, lasts };
}

test('the spray starts where the boat cuts the water: at the tips of the sponsons, the edge of the hull and the jets at the stern', () => {
  const { tip, edge, stern } = SPRAY_SOURCES;
  assert.ok(tip.from[0] > 1.29 && tip.from[0] < 1.6 && tip.from[2] > 1.4 && tip.from[2] < 1.75);
  assert.ok(edge.from[2] > 2 && edge.to[0] < 0.75);
  assert.ok(stern.from[2] < -1.9 && stern.from[0] < 0.25 && stern.to[0] > 0.25);
  for (const source of Object.values(SPRAY_SOURCES) as readonly SpraySource[]) assert.ok(source.from[2] >= source.to[2] && source.up[0] >= source.up[1]);
});

test('the sheets of a running boat stay under the eye behind it and leave it like a planing hull throws them, the crown of the splash stands well above them', () => {
  const { tip, edge, skirt } = SPRAY_SOURCES, crown = flight(THROW.crown.up[1], THROW.crown.drag);
  for (const { up, drag, lasts } of [tip, edge, skirt]) {
    const { high, lasts: falls } = flight(up[0], drag);
    assert.ok(high < 1.35, `${high}`);
    assert.ok(falls > lasts, `${falls}`);
    assert.ok(crown.high > flight(up[0] * THROW.pulse.range[1], drag).high * 1.3, `${crown.high}`);
  }
  for (const { out, carry } of [tip, edge, skirt]) {
    const angle = Math.atan2(out[0], FLOAT.speed * (1 - carry[0])) * 180 / Math.PI;
    assert.ok(angle > 20 && angle < 36, `${angle}`);
  }
  assert.ok(crown.high > 2.4 && crown.high < 3.6, `${crown.high}`);
});

test('the splash is thrown to the sides and forward, low in front of the car and low behind it', () => {
  const { turn, front, back, carry } = THROW.crown;
  assert.ok(turn[0] < 45 && turn[1] > 90 && carry[0] > carry[1]);
  assert.ok(front[0] > 0.4 && back[0] > 0.6);
  assert.doesNotMatch(THROW_GLSL, /undefined|NaN|\[object/);
});
