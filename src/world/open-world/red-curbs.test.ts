import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { TOWN } from '../../../sim/world/town.ts';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { townCrossings } from '../../../sim/world/town.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { curbPaintGeometry, mergeSpans, planRedCurbs, RED_CURBS, subtractSpans } from './red-curbs.ts';
import { STREET_EDGE, streetGaps } from './town-curbs.ts';

const world = buildWorld(MALIBU);
const crossings = townCrossings(world);
const runs = planRedCurbs(world, crossings);

test('spans merge where they overlap and lose the parts inside holes', () => {
  assert.deepEqual(mergeSpans([[5, 9], [0, 2], [1, 4]]), [[0, 4], [5, 9]]);
  assert.deepEqual(subtractSpans([[0, 10]], [[3, 4], [8, 20]]), [[0, 3], [4, 8]]);
});

test('red curbs paint junction corners and hydrant frontages on town streets only', () => {
  assert.ok(runs.length > 100);
  for (const run of runs) {
    assert.equal(run.road.kind, 'street');
    assert.ok(run.from >= 0 && run.to <= run.road.length && run.to > run.from);
  }
});

test('paint never runs into a junction mouth or across a driveway', () => {
  for (const run of runs) {
    const gaps = streetGaps(world, run.road, crossings);
    for (const [at, half] of gaps.junctions) assert.ok(run.to <= at - half + 1e-6 || run.from >= at + half - 1e-6);
    for (const drive of gaps.drives.filter((candidate) => candidate.side === run.side)) {
      const reach = STREET_EDGE.driveHalfWidth + STREET_EDGE.driveTaper;
      assert.ok(run.to <= drive.at - reach || run.from >= drive.at + reach);
    }
  }
});

test('the painted strip follows the curb profile just proud of the concrete', () => {
  const run = runs[0];
  assert.ok(run);
  const gaps = streetGaps(world, run.road, crossings);
  const geometry = curbPaintGeometry(run, { junctions: gaps.junctions, crossings: gaps.crossings, drives: [] });
  const position = geometry.getAttribute('position');
  let top = -Infinity;
  for (let i = 0; i < position.count; i++) top = Math.max(top, position.getY(i));
  assert.ok(top > TOWN.curbHeight && top < TOWN.curbHeight + 0.02);
  assert.ok((geometry.getIndex()?.count ?? 0) > 0);
});

test('the curb paint texture ships with the build', () => {
  assert.ok(existsSync(`public/${RED_CURBS.url}`));
});
