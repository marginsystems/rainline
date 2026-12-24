import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEADS_GLSL, dropReach, DROPS, DROPS_GLSL, dropTravel } from './drops.ts';

const { radius, tall, sizes, street } = DROPS;
const phase = (travel: number, every: number): number => travel / every - Math.floor(travel / every);

test('the largest drop stays inside its own cell, so no drop is cut off straight', () => {
  const widest = radius[1] * dropReach();
  assert.ok(widest < 0.5 && widest / tall[0] < 0.5, `${widest / tall[0]} of a cell`);
  for (const { cell: [across, up], share } of sizes) assert.ok(up > across && share > 0 && share <= 1);
});

test('the lamps in the drops go on in step when their road starts again', () => {
  for (const { way: [x, y], every } of street.lamps) {
    assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-3);
    assert.equal(street.wrap % every, 0);
  }
  let travel = 0, wraps = 0;
  const speed = 210, dt = 1 / 60, step = speed / street.kmhPerMetre * dt;
  for (let i = 0; i < street.wrap / step * 2.5; i++) {
    const next = dropTravel(travel, speed, dt);
    if (next < travel) wraps++;
    for (const { every } of street.lamps) {
      const moved = phase(next, every) - phase(travel, every);
      assert.ok(Math.abs((moved < 0 ? moved + 1 : moved) - step / every) < 1e-6, `lamp jumps at ${travel}`);
    }
    travel = next;
  }
  assert.equal(wraps, 2);
  assert.equal(dropTravel(12, 0, dt), 12);
});

test('a drop is clear with a bright edge and never hides the road behind it', () => {
  const { cover, brim, trail } = DROPS;
  assert.ok(trail.cover < cover.middle && cover.middle < cover.brim && cover.brim < 0.5);
  assert.ok(brim.from < brim.to && brim.to < 1 && brim.above > 0 && brim.below > brim.above && brim.least > 0 && brim.gain >= 1);
});

test('nothing that runs for single drops asks its neighbours, and no number is missing', () => {
  for (const text of [BEADS_GLSL, DROPS_GLSL]) assert.doesNotMatch(text, /NaN|undefined|Infinity/);
  assert.ok(DROPS_GLSL.includes('vec4 dropLight(') && !DROPS_GLSL.includes('fwidth('));
});
