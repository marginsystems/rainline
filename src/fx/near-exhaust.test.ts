import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNearExhaust, trafficTailpipe } from './near-exhaust.ts';
import type { ParticleSpawn } from './particles.ts';
import { VAPOUR_TILE } from './vehicle-vapour.ts';

test('only the nearest five cars produce exhaust and distant traffic fades', () => {
  const puffs: ParticleSpawn[] = [];
  const exhaust = createNearExhaust((puff) => puffs.push(puff), () => 0.99);
  exhaust.begin(0, 0, 25);
  for (const distance of [40, 22, 18, 9, 4, 7, 5, 15]) {
    exhaust.offer(String(distance), { x: distance, y: 0, z: 0, yaw: 0, speed: 0 }, [0, 0.25, -2]);
  }
  exhaust.emit(0.1, 0.5);
  assert.deepEqual(puffs.map((puff) => puff.x), [4, 5, 7, 9, 15]);
  assert.ok(puffs[0] && puffs[4] && puffs[0].alpha > puffs[4].alpha);
  assert.ok(puffs.every((puff) => puff.tile === VAPOUR_TILE.exhaust && puff.z === -2));

  puffs.length = 0;
  exhaust.begin(0, 0, 0);
  exhaust.offer('4', { x: 4, y: 0, z: 0, yaw: 0, speed: 0 }, [0, 0.25, -2]);
  exhaust.emit(0.1, 1);
  assert.equal(puffs.length, 0);
});

test('the exhaust originates behind the wheelbase and follows vehicle orientation', () => {
  const puffs: ParticleSpawn[] = [];
  const exhaust = createNearExhaust((puff) => puffs.push(puff), () => 0.99);
  const pipe = trafficTailpipe(1, -2.5);
  exhaust.begin(4, 0, 20);
  exhaust.offer('turn', { x: 4, y: 0.2, z: 0, yaw: Math.PI / 2, speed: 0 }, pipe);
  exhaust.emit(0.1, 0);
  const puff = puffs[0];
  assert.ok(puff);
  assert.ok(Math.abs(puff.x - (4 + pipe[2])) < 1e-8);
  assert.ok(Math.abs(puff.z + pipe[0]) < 1e-8);
  assert.ok(puff.y > 0.2 && puff.vx < 0);
});
