import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLY } from '../../sim/mirage/craft.ts';
import { CRAFT_PLACES } from '../world/craft-pose.ts';
import { buildThreads, CONTRAIL, THREAD_SHADERS, threadGeometry } from './contrail.ts';
import { craftUniforms } from './craft-light.ts';
import { createCraftTrail, TRAIL } from './craft-trail.ts';
import { createSeaTextures } from './sea-textures.ts';

test('two threads, one on each side, and no face between them', () => {
  const rows = 5, geometry = threadGeometry(rows), places = geometry.getAttribute('position'), index = geometry.getIndex();
  assert.equal(places.count, rows * 4);
  assert.ok(index);
  const sideOf = (corner: number): number => places.getZ(index.getX(corner));
  for (let i = 0; i < index.count; i += 3) assert.ok(sideOf(i) === sideOf(i + 1) && sideOf(i) === sideOf(i + 2));
});

test('the vapour starts at the very tip of the wing, almost invisible, opens to a third of a metre and is gone within fifteen metres', () => {
  const { at, half, opens, reach, rises, fades, curl } = CONTRAIL.tips, wideAt = (metres: number): number => 2 * (half[0] + (half[1] - half[0]) * (1 - Math.exp(-metres / opens)));
  assert.deepEqual(at, CRAFT_PLACES.wingTip);
  assert.ok(wideAt(0) < 0.08 && wideAt(3) > 0.25 && wideAt(10) > 0.3 && wideAt(10) <= 0.4);
  assert.ok(curl.wide[1] < half[1]);
  assert.ok(rises[0] < 0.1 && rises[1] < fades[1] / 3);
  assert.ok(fades[1] >= 10 && fades[1] <= 15 && reach >= fades[1] && reach <= 15);
});

test('the vapour lets three quarters of the picture through, has gaps and is never a line as thin as a pixel', () => {
  const { opacity, gaps, seen, lasts, reach } = CONTRAIL.tips;
  assert.ok(opacity <= 0.25);
  assert.ok(gaps.cut[0] > 0.1 && gaps.cut[1] < 0.8 && gaps.from[1] < reach);
  assert.ok(seen[0] >= 1 && seen[1] >= 2);
  assert.ok(lasts * FLY.brake > reach * 0.9);
});

test('the water leaves from the wheels and every craft has its own two threads', () => {
  assert.ok(CONTRAIL.tracks.at < 1.2);
  const { tips, tracks } = buildThreads(craftUniforms(createCraftTrail(), createSeaTextures()));
  assert.deepEqual([tips.length, tracks.length], [TRAIL.bodies, TRAIL.bodies]);
  for (const text of Object.values(THREAD_SHADERS).flat()) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});
