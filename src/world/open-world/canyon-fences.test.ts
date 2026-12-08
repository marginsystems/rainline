import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { CANYON_FENCES, fenceWires, planCanyonFences, postTop } from './canyon-fences.ts';
import { hillsHeightAt } from './lush-grass.ts';

const world = buildWorld(MALIBU);

test('ranch fences run in broken stretches along the canyon road, off the asphalt and the hills', () => {
  const runs = planCanyonFences(world);
  assert.ok(runs.length > 4, `${runs.length} runs`);
  const posts = runs.flatMap((run) => run.posts);
  assert.ok(posts.length > 150 && posts.length < 3000, `${posts.length} posts`);
  for (const post of posts) {
    assert.ok(!onAnyRoad(world.index, post.x, post.z, CANYON_FENCES.roadMargin));
    const ground = hillsHeightAt(world.mounds, post.x, post.z);
    assert.ok(ground <= CANYON_FENCES.maxGround);
    assert.ok(Math.abs(post.y + CANYON_FENCES.postSink - ground) < 1e-9, 'every post is set into the ground');
  }
  for (const run of runs) {
    for (let i = 1; i < run.posts.length; i++) {
      const a = run.posts[i - 1], b = run.posts[i];
      if (a && b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) <= CANYON_FENCES.maxSpan, 'spans stay short enough to read as one fence');
    }
  }
  assert.deepEqual(planCanyonFences(world), runs);
});

test('wire strands sag between posts and hang at stock-fence heights', () => {
  const runs = planCanyonFences(world);
  const wires = fenceWires(runs, world.map.seed);
  assert.ok(wires.length > runs.length * CANYON_FENCES.pieces);
  const [first] = runs;
  const [a, b] = first?.posts ?? [];
  assert.ok(a && b);
  const low = postTop(a, CANYON_FENCES.strands[0]);
  assert.ok(low.y - (a.y + CANYON_FENCES.postSink) > 0.35);
  const middle = wires.find((wire) => Math.abs(wire.to[0] - (a.x + b.x) / 2) < 0.6 && Math.abs(wire.to[2] - (a.z + b.z) / 2) < 0.6);
  if (middle) assert.ok(middle.to[1] < Math.max(postTop(a, CANYON_FENCES.strands[2]).y, postTop(b, CANYON_FENCES.strands[2]).y) + 1e-6);
  assert.ok(wires.every((wire) => wire.width === CANYON_FENCES.wireMetres));
});

test('the scanned post wood ships', () => {
  for (const url of [CANYON_FENCES.diffUrl, CANYON_FENCES.normalUrl]) assert.ok(existsSync(new URL(`../../../public/${url}`, import.meta.url)));
});
