import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCraft } from '../../sim/mirage/craft.ts';
import { createCraftCrew, type Sailor } from './craft-crew.ts';
import { TRAIL } from './craft-trail.ts';

const rival = (x: number): Sailor => ({ body: { x, z: 4, yaw: 0.5 }, height: -7, pitch: 0.1, roll: 0.2, speed: 50, airborne: x > 15, craft: createCraft() });

test('the player sits in front, the rivals keep their seats and nobody is made anew every frame', () => {
  const crew = createCraftCrew(), root = new THREE.Object3D(), craft = createCraft();
  root.position.set(1, 2, 3);
  root.rotation.set(0.3, 0.4, 0.5, 'YXZ');
  const first = crew(root, craft, 60, [rival(10), rival(20)], true), [mine, dry, second] = first;
  assert.equal(first.length, TRAIL.bodies);
  assert.deepEqual(mine && [mine.x, mine.y, mine.z, mine.yaw, mine.pitch, mine.roll, mine.speed, mine.craft === craft], [1, 2, 3, 0.4, 0.3, 0.5, 60, true]);
  assert.deepEqual(second && [second.x, second.y, second.z, second.yaw, second.pitch, second.roll, second.speed], [20, -7, 4, 0.5, 0.1, 0.2, 50]);
  assert.deepEqual([mine?.airborne, dry?.airborne, second?.airborne], [true, false, true]);
  assert.equal(first[3], null);
  const next = crew(root, null, 0, [rival(11)]);
  assert.ok(next === first && next[0] === null && next[1]?.x === 11 && next[2] === null);
});
