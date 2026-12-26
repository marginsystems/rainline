import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { buildFoot, DRAW_FOOT } from './draw-foot.ts';
import { DRAWBRIDGE } from './draw-plan.ts';
import { acrossOn, alongOn, railOn, rampSections, spotOn, waysOf } from './way-deck.ts';

const { track } = BAKE_WORLD, { track: sky } = waysOf(track).sky, base = rampSections(track).find(({ to }) => to > SKY.climbs)?.from ?? 0;
const { lies, turns } = buildFoot(track, base), pivot = new THREE.Vector3(...spotOn(sky, base, 0)), axis = new THREE.Vector3(...acrossOn(sky, base)), ahead = new THREE.Vector3(...alongOn(sky, base));

const cornersOf = (part: THREE.BufferGeometry | null): { readonly on: number; readonly lateral: number; readonly y: number }[] => {
  const place = part?.getAttribute('position');
  return place ? Array.from({ length: place.count }, (_, i) => {
    const off = new THREE.Vector3().fromBufferAttribute(place, i).sub(pivot);
    return { on: off.dot(ahead), lateral: off.dot(axis), y: off.y };
  }) : [];
};
const still = cornersOf(lies), moves = cornersOf(turns);

test('the finger joint lies flat on the road from kerb to kerb, thinner than a tyre notices', () => {
  for (const { y } of [...still, ...moves]) assert.ok(y < 0.02 && y > -0.06, `${y}`);
  for (const part of [still, moves]) {
    const reach = part.map(({ lateral }) => lateral);
    assert.ok(Math.max(...reach) > railOn(track, base, 1) && Math.min(...reach) < -railOn(track, base, -1));
  }
});

test('the fingers of the leaf lie between those of the road, and all of them sink under the road when the leaf stands', () => {
  const { comb } = DRAW_FOOT, fingers = (part: typeof still): number[] => [...new Set(part.filter(({ on, y }) => on < -0.01 && on > -comb.reach + 0.01 && y > 0.01).map(({ lateral }) => Number(lateral.toFixed(3))))].sort((a, b) => a - b);
  const road = fingers(still), leaf = fingers(moves);
  assert.ok(road.length > 60 && leaf.length > 60);
  for (const at of leaf) assert.ok(Math.min(...road.map((other) => Math.abs(other - at))) > comb.gap - 0.002, `${at}`);
  for (const { on, y } of moves) if (on < 0) assert.ok(Math.cos(DRAWBRIDGE.stands) * y + Math.sin(DRAWBRIDGE.stands) * on < DRAW_FOOT.high);
});
