import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { CHAIN_LINK, fabricQuads, fabricSpans, fenceWires, planChainLinkFences, postStations } from './chain-link-fences.ts';
import type { LineSegment } from '../coast/thin-line.ts';

const world = buildWorld(MALIBU);
const runs = planChainLinkFences(world);

test('fences close warehouse yards between two buildings', () => {
  assert.ok(runs.length >= 20);
  assert.deepEqual([...new Set(runs.map((run) => run.column))].sort(), [0, 1, 2]);
  for (const run of runs) {
    const bx = run.ax + run.tx * run.length, bz = run.az + run.tz * run.length;
    const touches = (x: number, z: number) => world.blocks.some((block) =>
      x >= block.minX - CHAIN_LINK.wallGap - 1e-6 && x <= block.maxX + CHAIN_LINK.wallGap + 1e-6
      && z >= block.minZ - CHAIN_LINK.wallGap - 1e-6 && z <= block.maxZ + CHAIN_LINK.wallGap + 1e-6);
    assert.ok(touches(run.ax, run.az) && touches(bx, bz));
    assert.ok(Math.abs(run.tx * run.nx + run.tz * run.nz) < 1e-9);
  }
});

test('fence lines stay off the road and face a street', () => {
  for (const run of runs) {
    for (let s = 0; s <= run.length; s += 1) assert.equal(onAnyRoad(world.index, run.ax + run.tx * s, run.az + run.tz * s, 0), null);
    const mid = { x: run.ax + run.tx * run.length / 2, z: run.az + run.tz * run.length / 2 };
    let street = false;
    for (let d = 0; d <= CHAIN_LINK.roadProbe[1] + 6; d += 1) street ||= !!onAnyRoad(world.index, mid.x + run.nx * d, mid.z + run.nz * d, 4);
    assert.ok(street);
  }
});

test('posts are no more than one bay apart and gates sit inside the run', () => {
  for (const run of runs) {
    const posts = postStations(run).map((post) => post.at).sort((a, b) => a - b);
    assert.equal(posts[0], 0);
    assert.equal(posts[posts.length - 1], run.length);
    for (let i = 1; i < posts.length; i++) {
      const gap = (posts[i] ?? 0) - (posts[i - 1] ?? 0);
      const gateSpan = run.gate && Math.abs((posts[i - 1] ?? 0) - run.gate.from) < 1e-9;
      assert.ok(gap <= CHAIN_LINK.postSpacing + 1e-9 || gateSpan);
    }
    if (run.gate) assert.ok(run.gate.from >= CHAIN_LINK.gateMargin - 1e-9 && run.gate.to <= run.length - CHAIN_LINK.gateMargin + 1e-9);
    for (const [from, to] of fabricSpans(run)) assert.ok(from >= -1e-9 && to <= run.length + 1e-9 && to > from);
  }
});

test('fabric samples one atlas column per run', () => {
  for (const run of runs) {
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    fabricQuads(run, positions, normals, uvs, indices);
    for (let i = 0; i < uvs.length; i += 2) {
      const u = uvs[i] ?? 0;
      assert.ok(u >= run.column / CHAIN_LINK.columns - 1e-6 && u <= (run.column + 1) / CHAIN_LINK.columns + 1e-6);
    }
  }
});

test('barbed strands ride above the fabric', () => {
  const segments: LineSegment[] = [];
  for (const run of runs) fenceWires(run, segments);
  assert.ok(segments.some((segment) => segment.from[1] > CHAIN_LINK.groundY + CHAIN_LINK.postTop));
  for (const segment of segments) assert.ok(segment.from[1] > CHAIN_LINK.groundY && segment.to[1] > CHAIN_LINK.groundY);
});

test('the chain-link atlas ships', () => {
  assert.ok(existsSync(new URL(`../../../public/${CHAIN_LINK.url}`, import.meta.url)));
});
