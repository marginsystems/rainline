import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { GUTTER_DEBRIS, gutterGeometry, gutterRuns } from './gutter-debris.ts';

const world = buildWorld(MALIBU);
const runs = gutterRuns(world);

test('gutter runs line both curbs of every town street and stop short of junctions', () => {
  const streets = world.roads.filter((road) => road.kind === 'street');
  for (const road of streets) for (const side of [-1, 1]) assert.ok(runs.some((run) => run.road === road && run.side === side));
  for (const run of runs) assert.ok(run.to > run.from && (run.to - run.from) * run.road.spacing <= GUTTER_DEBRIS.chunkMetres + run.road.spacing);
});

test('gutter ribbons face up, hug the curb and read their own half of the strip', () => {
  for (const run of runs.slice(0, 12)) {
    for (let variant = 0; variant < GUTTER_DEBRIS.variants; variant++) {
      const geometry = gutterGeometry(run, variant, 3);
      const normal = geometry.getAttribute('normal');
      for (let i = 0; i < normal.count; i++) assert.ok(normal.getY(i) > 0.99);
      const uv = geometry.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) assert.ok(uv.getX(i) >= variant / GUTTER_DEBRIS.variants - 1e-6 && uv.getX(i) <= (variant + 1) / GUTTER_DEBRIS.variants + 1e-6);
      const position = geometry.getAttribute('position');
      const sample = run.road.samples[run.from];
      assert.ok(sample);
      const outer = new THREE.Vector2(position.getX(1) - sample.x, position.getZ(1) - sample.z).length();
      assert.ok(Math.abs(outer - run.road.halfWidth) < 1e-3);
    }
  }
  assert.ok(existsSync(`public/${GUTTER_DEBRIS.url}`));
});
