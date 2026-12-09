import assert from 'node:assert/strict';
import test from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { railPoint } from '../../../sim/world/guardrails.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { HIGHWAY } from '../coast/road.ts';
import { beamGeometry, GUARDRAILS, guardrailPosts } from './canyon-guardrails.ts';

const world = buildWorld(MALIBU);
const runs = world.guardrailRuns;

test('guardrails line the canyon bends on both sides of the road', () => {
  assert.ok(runs.length >= 4);
  assert.ok(runs.every((run) => run.road.kind === 'canyon'));
  assert.ok(runs.some((run) => run.side === 1) && runs.some((run) => run.side === -1));
  for (const run of runs) assert.ok((run.to - run.from) * run.road.spacing >= GUARDRAILS.minRunMetres - 1);
});

test('each run guards the outside of a sharp bend', () => {
  for (const run of runs) {
    const sharp = run.road.samples.slice(run.from, run.to + 1).reduce((best, sample) => Math.max(best, Math.abs(sample.curvature)), 0);
    assert.ok(sharp >= GUARDRAILS.minCurvature);
    const mid = Math.round((run.from + run.to) / 2);
    const before = run.road.samples[run.from], after = run.road.samples[run.to], here = run.road.samples[mid];
    assert.ok(before && after && here);
    const bend = (after.tx - before.tx) * here.nx + (after.tz - before.tz) * here.nz;
    assert.equal(Math.sign(bend), -run.side);
  }
});

test('rails stay off other roads', () => {
  for (const run of runs) {
    for (let i = run.from; i <= run.to; i++) {
      const point = railPoint(run.road, run.side, i);
      assert.ok(point);
      const hit = onAnyRoad(world.index, point.x, point.z);
      assert.ok(hit === null || hit === run.road);
    }
  }
});

test('beam ends turn down into the ground', () => {
  const geometry = beamGeometry(runs.slice(0, 1));
  const position = geometry.getAttribute('position');
  let lowest = Infinity, highest = -Infinity;
  for (let i = 0; i < position.count; i++) {
    lowest = Math.min(lowest, position.getY(i));
    highest = Math.max(highest, position.getY(i));
  }
  assert.ok(lowest < 0);
  assert.ok(highest > HIGHWAY.railLow + HIGHWAY.railHeight * 0.9);
});

test('posts stand behind the beam at the standard spacing', () => {
  const posts = guardrailPosts(runs);
  assert.ok(posts.length > 100);
  for (const post of posts) {
    assert.ok(post.top > 0 && post.top <= GUARDRAILS.postTop);
    const placed = runs.some((run) => run.road.samples.slice(run.from, run.to + 1).some((sample) => {
      const along = (post.x - sample.x) * sample.tx + (post.z - sample.z) * sample.tz;
      const lateral = (post.x - sample.x) * sample.nx + (post.z - sample.z) * sample.nz;
      return Math.abs(along) < 0.01 && Math.sign(lateral) === run.side && Math.abs(lateral) >= run.road.halfWidth + GUARDRAILS.offset + GUARDRAILS.blockSize[2];
    }));
    assert.ok(placed);
  }
});
