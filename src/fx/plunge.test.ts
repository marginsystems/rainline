import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAND } from '../world/mirage/ground-plan.ts';
import { seededRandom } from '../world/random.ts';
import type { ParticleSpawn } from './particles.ts';
import { createPlunge, PLUNGE } from './plunge.ts';

const at = { x: 40, z: -12, yaw: 0.6 };

function sea() {
  const drops: ParticleSpawn[] = [], told: string[] = [], smoke = { ground: 0, spawn: (drop: ParticleSpawn) => void drops.push(drop) };
  const plunge = createPlunge({ smoke, random: seededRandom(4), splash: () => void told.push('splash'), veil: (on) => void told.push(on ? 'dark' : 'light'), back: () => void told.push('back') });
  return { drops, told, smoke, plunge };
}

test('a car that falls in splashes once, goes dark and is back with one message', () => {
  const { drops, told, smoke, plunge } = sea();
  plunge.step({ sunk: 0, rescued: false }, at);
  assert.deepEqual([drops.length, told.length, smoke.ground], [0, 0, 0]);
  for (let i = 1; i < 60; i++) plunge.step({ sunk: i / 120, rescued: false }, at);
  assert.equal(drops.length, PLUNGE.drops + PLUNGE.mist);
  assert.equal(smoke.ground, PLUNGE.sea);
  assert.ok(Math.abs(PLUNGE.sea - LAND.seaLevel) < 0.1);
  for (const { x, y, z, vy, floor } of drops) assert.ok(Math.hypot(x - at.x, z - at.z) <= PLUNGE.reach[1] + 1e-9 && y === PLUNGE.sea && floor === PLUNGE.sea && vy > 0);
  plunge.step({ sunk: 0, rescued: true }, at);
  assert.deepEqual(told, ['splash', 'dark', 'light', 'back']);
  assert.equal(smoke.ground, 0);
});

test('a car that is put back by hand while it sinks sees again at once, and can fall in once more', () => {
  const { drops, told, smoke, plunge } = sea(), sink = (): void => { for (let i = 1; i < 30; i++) plunge.step({ sunk: i / 120, rescued: false }, at); };
  sink();
  for (let i = 0; i < 3; i++) plunge.step({ sunk: 0, rescued: false }, at);
  assert.deepEqual(told, ['splash', 'dark', 'light']);
  assert.equal(smoke.ground, 0);
  sink();
  assert.deepEqual(told, ['splash', 'dark', 'light', 'splash', 'dark']);
  assert.deepEqual([drops.length, smoke.ground], [(PLUNGE.drops + PLUNGE.mist) * 2, PLUNGE.sea]);
});
