import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLanding, LANDING, landingForce } from './landing.ts';
import type { ParticleSpawn } from './particles.ts';

const STEP = 1 / 120, SPEED = 60;

function land(metres: number, seconds: number) {
  const thrown: { spark: ParticleSpawn; carZ: number }[] = [], car = { x: 0, z: 0, yaw: 0, vx: 0, vz: SPEED };
  const landing = createLanding({ spawn: (spark) => { thrown.push({ spark, carZ: car.z }); } });
  const perStep: number[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    car.z += SPEED * STEP;
    const before = thrown.length;
    assert.equal(landing(car, 5, i === 0 ? metres : null, STEP), i === 0 ? metres : null);
    perStep.push(thrown.length - before);
  }
  return { thrown, perStep };
}

test('a hop throws no sparks and a full jump throws the most', () => {
  assert.equal(landingForce(LANDING.metres[0] - 5), 0);
  assert.equal(landingForce(LANDING.metres[1] + 20), 1);
  assert.ok(landingForce(70) > 0 && landingForce(70) < 1);
  const [hop, short, long] = [LANDING.metres[0] - 5, LANDING.metres[0] + 8, LANDING.metres[1] + 5].map((metres) => land(metres, 1).thrown.length);
  assert.equal(hop, 0);
  assert.ok((short ?? 0) > 20 && (long ?? 0) > (short ?? 0) * 1.8, `${short} ${long}`);
});

test('the sparks run out from under the car for a moment and never leave one point together', () => {
  const { thrown, perStep } = land(90, 1);
  assert.ok(Math.max(...perStep) <= 14, `${Math.max(...perStep)} at once`);
  assert.ok(perStep.slice(0, 6).every((count) => count > 0));
  assert.ok(perStep.slice(Math.ceil(LANDING.seconds / STEP) + 1).every((count) => count === 0));
  for (const { spark, carZ } of thrown) {
    assert.ok(Math.abs(spark.x) <= LANDING.across && spark.z - carZ < 2.3 && spark.z - carZ > -2.3 - SPEED * STEP);
    assert.ok(spark.vz > SPEED * 0.4 && spark.vz < SPEED && spark.floor === 5);
  }
});
