import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, STATION } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createMirageUniforms } from './finish.ts';
import { vergeHeight } from './ground-plan.ts';
import type { LandAssets } from './land.ts';
import { SCREE } from './scree-plan.ts';
import { buildScree, screeProfile, SCREE_LIT, SCREE_NORMAL } from './scree.ts';

test('the fallen soil starts under the verge and dives under the bank, so no edge hangs in the air', () => {
  for (const station of [40, STATION.tunnelFrom - 70, 700, 2100]) {
    const points = screeProfile(station), first = points[0], last = points[points.length - 1];
    assert.ok(first && last);
    assert.ok(first.y < vergeHeight(first.lateral), `${first.y} at ${station}`);
    assert.ok(last.y < Math.max(...points.map(({ y }) => y)) - 0.4, `${last.y} at ${station}`);
  }
});

test('it is one small mesh of its own that the light plan never reads', () => {
  const mesh = buildScree(buildTrack(MIRAGE_COAST), { ground: {} } as LandAssets, createMirageUniforms()), corners = mesh.geometry.getIndex()?.count ?? 0;
  assert.equal(mesh.name, 'flora');
  assert.ok(corners > 0 && corners / 3 < 26000, `${corners / 3} triangles`);
  for (const name of ['aHeap', 'aCut']) assert.equal(mesh.geometry.getAttribute(name).count, mesh.geometry.getAttribute('position').count);
  assert.equal(mesh.geometry.getAttribute('aHeap').getX(SCREE.laterals.length - 1), 1);
});

test('its shader writes every number as a decimal', () => {
  for (const glsl of [SCREE_NORMAL, SCREE_LIT]) {
    assert.deepEqual(glsl.match(/(?<![\w.])\d+(?![\w.])/g), null);
    assert.ok(!/undefined|NaN/.test(glsl));
  }
});
