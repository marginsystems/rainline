import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { bleachedWood, FALLEN_LOGS, groundNormal, logMatrix, planFallenLogs } from './fallen-logs.ts';
import { hillsHeightAt } from './lush-grass.ts';

const world = buildWorld(MALIBU);
const logs = planFallenLogs(world);

test('logs lie at hill toes and along the canyon verges, never on a road', () => {
  assert.ok(logs.length > 40 && logs.length < 200, `${logs.length} logs`);
  for (const log of logs) {
    const half = (FALLEN_LOGS.length * log.scale) / 2;
    const end = new THREE.Vector3(half, 0, 0).applyMatrix4(logMatrix({ ...log, y: 0, pitch: 0, scale: 1 }));
    for (const [x, z] of [[log.x, log.z], [end.x, end.z]] as const) assert.equal(onAnyRoad(world.index, x, z, FALLEN_LOGS.roadMargin), null);
  }
  assert.deepEqual(planFallenLogs(world), logs);
});

test('each log follows the slope and sinks a little into the ground', () => {
  for (const log of logs) {
    assert.ok(Math.abs(log.pitch) <= FALLEN_LOGS.maxPitch);
    const ground = hillsHeightAt(world.mounds, log.x, log.z);
    assert.ok(log.y < ground + FALLEN_LOGS.height * log.scale * 0.5 + 0.5);
    const head = new THREE.Vector3(FALLEN_LOGS.length / 2, 0, 0).applyMatrix4(logMatrix(log));
    const rise = head.y - log.y;
    assert.ok(Math.abs(rise - Math.sin(log.pitch) * FALLEN_LOGS.length * log.scale / 2) < 1e-6);
  }
});

test('shadow decals tilt with the ground and the wood is sun-bleached', () => {
  const flat = groundNormal(world, 0, 400);
  assert.ok(flat.y > 0.999);
  const steepest = Math.min(...logs.map((log) => groundNormal(world, log.x, log.z).y));
  assert.ok(steepest < 0.99 && steepest > 0);
  const wood = bleachedWood(new THREE.MeshStandardMaterial({ color: 0x404040 }));
  assert.ok(wood instanceof THREE.MeshStandardMaterial && wood.color.r > new THREE.Color(0x404040).r);
});
