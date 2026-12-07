import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld, sandStartAt } from '../../../sim/world/world.ts';
import { DELINEATORS, delineatorMatrix, planDelineators } from './delineators.ts';

const world = buildWorld(MALIBU);
const posts = planDelineators(world);
const edged = world.roads.filter((road) => road.kind === 'highway' || road.kind === 'canyon');

function nearestEdge(x: number, z: number): number {
  let best = Infinity;
  for (const road of edged) {
    for (const sample of road.samples) {
      const across = Math.abs((x - sample.x) * sample.nx + (z - sample.z) * sample.nz);
      const along = Math.abs((x - sample.x) * sample.tx + (z - sample.z) * sample.tz);
      if (along < road.spacing) best = Math.min(best, across - road.halfWidth);
    }
  }
  return best;
}

test('posts line the shoulders of PCH and Latigo, off the pavement and the sand', () => {
  assert.ok(posts.length > 150);
  for (const post of posts) {
    const edge = nearestEdge(post.x, post.z);
    assert.ok(edge > DELINEATORS.offset[0] - 0.3 && edge < DELINEATORS.offset[1] + 0.3, `${edge}`);
    assert.ok(post.z < sandStartAt(world, post.x) - DELINEATORS.sandMargin);
  }
});

test('most posts stand upright and the few knocked ones lean away from the road', () => {
  const knocked = posts.filter((post) => post.lean > DELINEATORS.wobble);
  assert.ok(knocked.length > 0 && knocked.length < posts.length * 0.15);
  assert.ok(posts.every((post) => post.lean <= DELINEATORS.knockedLean[1]));
});

test('each post keeps its height and tips by its lean', () => {
  const top = new THREE.Vector3();
  for (const post of posts.slice(0, 40)) {
    top.set(0, 1, 0).applyMatrix4(delineatorMatrix(post)).sub(new THREE.Vector3(post.x, DELINEATORS.y, post.z));
    assert.ok(Math.abs(top.length() - 1) < 1e-6);
    assert.ok(Math.abs(Math.acos(top.y) - post.lean) < 1e-4);
  }
  assert.ok(existsSync(`public/${DELINEATORS.url}`));
});
