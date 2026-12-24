import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { createWreckSmoke, wheelPuff, WRECK_SMOKE } from './car-puffs.ts';
import type { ParticleSpawn } from './particles.ts';
import { VAPOUR, VAPOUR_TILE } from './vehicle-vapour.ts';

test('a wheel on the road leaves grey rubber smoke and a wheel beside it brown dust, both where the wheel was when the puff was due', () => {
  const at = new Vector3(10, 0.13, 20), car = { vx: 0, vz: 40 }, rubber = wheelPuff(at, car, 0.01, true, 0), dust = wheelPuff(at, car, 0.01, false, 0);
  assert.deepEqual([rubber.x, rubber.y, rubber.z], [10, 0.13, 19.6]);
  assert.deepEqual([rubber.tile, dust.tile, rubber.colour, dust.colour], [VAPOUR_TILE.rubber, VAPOUR_TILE.dust, VAPOUR.smokeColour, VAPOUR.dustColour]);
  assert.ok(Math.abs(rubber.vz - car.vz * VAPOUR.tyreCarry) <= VAPOUR.tyreJitter);
  assert.ok(wheelPuff(at, car, 0, true, 1).alpha < rubber.alpha);
});

test('only a badly damaged car smokes from the bonnet, more the worse it is', () => {
  const count = (damage: number): number => {
    const puffs: ParticleSpawn[] = [], wreck = createWreckSmoke((puff) => puffs.push(puff), [0, 0.78, 1.38]);
    for (let tick = 0; tick < 60; tick++) wreck.emit({ damage, vx: 0, vz: 0 }, { localToWorld: (x, y, z, out) => out.set(x, y, z) }, 1 / 60);
    for (const { x, y, z, vy } of puffs) assert.ok(Math.abs(x) <= WRECK_SMOKE.across && y === 0.78 && z === 1.38 && vy >= WRECK_SMOKE.lift[0]);
    return puffs.length;
  };
  assert.equal(count(WRECK_SMOKE.fromDamage), 0);
  assert.ok(count(0.6) > 8 && count(1) > count(0.6));
});
