import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CAR_LOOK, shouldTriggerBackfire } from './car-model.ts';
import { EXHAUST_OUTLET_NAMES } from './exhaust-backfire.ts';

test('the shipped coupe provides both exhaust outlet markers', () => {
  const glb = readFileSync(new URL('../../public/models/car.glb', import.meta.url));
  const { nodes, scenes }: { nodes: { name: string }[]; scenes: { nodes: number[] }[] } =
    JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const rootNames = scenes[0]?.nodes.map((index) => nodes[index]?.name);
  for (const name of EXHAUST_OUTLET_NAMES) assert.ok(rootNames?.includes(name), name);
});

test('shouldTriggerBackfire fires on high-speed throttle upshifts and high-RPM throttle lifts only', () => {
  assert.equal(shouldTriggerBackfire(2, 1, 0.9, 0.9, 0.8, CAR_LOOK.backfireMinSpeed + 6), true);
  assert.equal(shouldTriggerBackfire(2, 1, 0.2, 0.2, 0.8, CAR_LOOK.backfireMinSpeed + 6), false);
  assert.equal(shouldTriggerBackfire(2, 1, 0.9, 0.9, 0.8, CAR_LOOK.backfireMinSpeed - 2), false);
  assert.equal(shouldTriggerBackfire(3, 3, 0.05, 0.9, CAR_LOOK.backfireLiftRpm + 0.1, CAR_LOOK.backfireMinSpeed + 8), true);
  assert.equal(shouldTriggerBackfire(3, 3, 0.05, 0.9, CAR_LOOK.backfireLiftRpm - 0.2, CAR_LOOK.backfireMinSpeed + 8), false);
  assert.equal(shouldTriggerBackfire(3, 3, 0.8, 0.8, 0.9, CAR_LOOK.backfireMinSpeed + 8), false);
});
