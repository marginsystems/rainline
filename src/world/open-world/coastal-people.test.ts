import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld, surfaceAt } from '../../../sim/world/world.ts';
import { balconyPose, buildCoastalPeople, type BalconyDoor, type CoastalPose } from './coastal-people.ts';

test('Malibu beach visitors occupy dry sand and cull by weather and distance', () => {
  const world = buildWorld(MALIBU);
  const people = buildCoastalPeople(world, []);
  assert.ok(people.towels.length > 8);
  assert.ok(people.maxVisitors > people.towels.length);
  for (const { x, z } of people.towels) assert.equal(surfaceAt(world, x, z), 'sand');
  const styles: string[] = [];
  people.visit(150, 550, 5, 100, 1, 0, (pose, _, style) => {
    assert.equal(surfaceAt(world, pose.x, pose.z), 'sand');
    styles.push(style);
  });
  assert.ok(styles.includes('seated'));
  assert.ok(styles.includes('beach'));
  people.visit(150, 550, 5, 100, 1, 1, () => assert.fail('Visitors stayed out in heavy rain'));
  people.visit(150, 180, 5, 100, 1, 0, () => assert.fail('Visitors rendered well inland'));
});

test('a balcony resident crosses the threshold, waits within the railing and returns indoors', () => {
  const door: BalconyDoor = { x: 8, y: 3.3, z: 19, yaw: Math.PI / 2, depth: 1.76, seed: 420 };
  const pose: CoastalPose = { x: 0, y: 0, z: 0, yaw: 0, stride: 0, walking: false, waiting: false };
  const states = new Set<string>();
  for (let time = 0; time <= 90; time += 0.1) {
    if (!balconyPose(door, time, pose)) {
      states.add('inside');
      continue;
    }
    assert.equal(pose.y, door.y);
    assert.equal(pose.z, door.z);
    assert.ok(pose.x > door.x - 0.31 && pose.x < door.x + door.depth - 0.3);
    states.add(pose.waiting ? 'waiting' : pose.yaw > Math.PI ? 'returning' : 'walking out');
  }
  assert.deepEqual(states, new Set(['inside', 'waiting', 'returning', 'walking out']));
});
