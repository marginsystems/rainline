import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCraft, FLY, type Craft } from '../../sim/mirage/craft.ts';
import { SEA_LEVEL } from '../../sim/mirage/sky-way.ts';
import { createCraftTrail, flameOf, lowOf, TRAIL, TRAIL_GLSL, vapourOf, wakeOf, type CraftBody } from './craft-trail.ts';

const craftOf = (some: Partial<Craft>): Craft => ({ ...createCraft(), ...some });
const body = (z: number, some: Partial<Craft> = {}, y: number = SEA_LEVEL - 0.1): CraftBody => ({ x: 0, y, z, yaw: 0, pitch: 0, roll: 0, speed: 60, airborne: false, craft: craftOf({ kind: 'boat', afloat: 1, ...some }) });
const DT = 1 / 60;

function texel(trail: ReturnType<typeof createCraftTrail>, row: number, back: number): number[] {
  const { head } = trail.states[0] ?? { head: 0 }, column = (head - back + TRAIL.samples) % TRAIL.samples, at = (row * TRAIL.samples + column) * 4;
  return Array.from((trail.texture.image.data as Float32Array).slice(at, at + 4));
}

test('the trail keeps real places in order, a step apart, with the live one in front', () => {
  for (const dt of [1 / 30, DT, 1 / 120]) {
    const trail = createCraftTrail();
    let z = 0;
    for (let i = 0; i < 4 / dt; i++) trail.record(0, body(z = i * 60 * dt), i * dt, dt);
    const { count } = trail.states[0] ?? { count: 0 };
    assert.ok(count > 60 && count <= TRAIL.samples);
    assert.ok(Math.abs((texel(trail, 0, 0)[2] ?? 0) - z) < 1e-3);
    for (let back = 1; back < count - 1; back++) {
      const apart = (texel(trail, 0, back - 1)[2] ?? 0) - (texel(trail, 0, back)[2] ?? 0);
      assert.ok(apart > 0 && apart < TRAIL.step + 60 * dt * 2 + 0.01, `${back} ${apart}`);
      if (back > 1) assert.ok(apart > TRAIL.step * 0.9, `${back} ${apart}`);
      assert.ok((texel(trail, 1, back - 1)[1] ?? 0) > (texel(trail, 1, back)[1] ?? 0));
    }
  }
});

test('a hard hit on the water marks one burst, small slaps do not', () => {
  const trail = createCraftTrail(), burst = trail.bursts[0], force = trail.burstForces[0];
  assert.ok(burst && force);
  trail.record(0, body(0), 1, DT);
  trail.record(0, body(1, { splash: 2.5 }), 1 + DT, DT);
  assert.ok(burst.w < 0);
  trail.record(0, body(2, { splash: 9 }), 1 + 2 * DT, DT);
  assert.ok(Math.abs(burst.w - 1 - 2 * DT) < 1e-9 && force.x > 0.8);
  trail.record(0, body(3, { splash: 8.8 }), 1 + 3 * DT, DT);
  assert.ok(Math.abs(burst.w - 1 - 2 * DT) < 1e-9);
});

test('a car that was in the water drips for some metres and then leaves no trail', () => {
  const trail = createCraftTrail();
  trail.record(0, body(0), 0, DT);
  let z = 0, clock = 0;
  const drive = (metres: number): void => {
    for (const until = z + metres; z < until;) trail.record(0, body(z += 0.8, { kind: 'car', afloat: 0 }, 0), clock += DT, DT);
  };
  drive(20);
  const { wet } = trail.states[0] ?? { wet: 0 };
  assert.ok(wet > 0.5 && wet < 0.9, String(wet));
  drive(TRAIL.runsDry);
  assert.equal(trail.states[0]?.wet, 0);
  drive((TRAIL.outlives + 1) * 0.8 / DT);
  assert.equal(trail.states[0]?.count, 0);
});

test('wet tyres only draw on the road, never in the air behind a car that jumps', () => {
  const trail = createCraftTrail(), { samples, rows } = TRAIL, texels = trail.texture.image.data, track = (): number => texels?.[((rows - 1) * samples + (trail.states[0]?.head ?? 0)) * 4 + 2] ?? -1;
  const wet = (z: number, airborne: boolean): CraftBody => ({ ...body(z, { kind: 'car', afloat: 0 }, airborne ? 0.8 : 0), airborne });
  trail.record(0, body(0), 0, DT);
  trail.record(0, wet(2, false), 0.1, DT);
  assert.ok(track() > 0.8, String(track()));
  trail.record(0, wet(4, true), 0.2, DT);
  assert.equal(track(), 0);
  trail.record(0, wet(6, false), 0.3, DT);
  assert.ok(track() > 0.7, String(track()));
});

test('the wake needs water, the low spray a low plane, the vapour a hard bank and the boat only burns when it is boosted', () => {
  assert.ok(wakeOf(body(0)) > 0.99 && wakeOf(body(0, {}, SEA_LEVEL + 1)) === 0);
  assert.ok(lowOf(body(0, { kind: 'plane' }, SEA_LEVEL + 3)) > 0.4 && lowOf(body(0, { kind: 'plane' }, SEA_LEVEL + 20)) === 0 && lowOf(body(0)) === 0);
  const parts = { wheels: 0, tail: 1, wings: 1, jet: 1, hull: 0 };
  const flying = { kind: 'plane', roll: 0, spin: 0, parts } as const;
  assert.equal(vapourOf(flying, 0), 0);
  assert.equal(vapourOf({ ...flying, roll: FLY.bankMost + 0.1 }, 0), 0);
  assert.ok(vapourOf({ ...flying, roll: -(FLY.bankMost + FLY.bankSteer) }, 0) > 0.95);
  assert.ok(vapourOf(flying, 60) > 0.9 && vapourOf({ ...flying, spin: 0.5 }, 0) > 0.9);
  assert.equal(vapourOf({ ...flying, parts: { ...parts, wings: 0.5 } }, 60), 0);
  assert.ok(flameOf({ kind: 'boat', thrust: 0.6, parts }) === 0 && flameOf({ kind: 'boat', thrust: 1, parts }) === 1 && flameOf({ kind: 'plane', thrust: 0.6, parts }) === 0.6);
});

test('the flame waits until the nozzle stands behind the car, and goes out before it leaves', () => {
  const lit = (jet: number): number => flameOf({ kind: 'plane', thrust: 1, parts: { wheels: 1, tail: 1, wings: 1, jet, hull: 0 } });
  assert.ok(lit(0) === 0 && lit(0.6) === 0 && lit(0.75) > 0.3 && lit(0.75) < 0.6 && lit(1) === 1);
});

test('the search through the trail halves often enough to reach every sample', () => {
  assert.ok(2 ** TRAIL.halvings >= TRAIL.samples);
  assert.doesNotMatch(TRAIL_GLSL, /undefined|NaN|\[object/);
});
