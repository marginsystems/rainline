import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { railOffset } from '../../../sim/relief.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { metresPerPixel } from '../../render/pixel-footprint.ts';
import { FRAME } from './deck-build.ts';
import { DRAWBRIDGE } from './draw-plan.ts';
import { buildTruss, DRAW_TRUSS, trussPanels } from './draw-truss.ts';
import { acrossOn, alongOn, besideMain, floorAt, nearestOn, railOn, rampSections, spotOn, waysOf } from './way-deck.ts';

const { track } = BAKE_WORLD, { sky: { track: sky }, bridge } = waysOf(track), base = rampSections(track).find(({ to }) => to > SKY.climbs)?.from ?? 0;
const bays = buildTruss(track, base), pivot = new THREE.Vector3(...spotOn(sky, base, 0)), axis = new THREE.Vector3(...acrossOn(sky, base)), ahead = new THREE.Vector3(...alongOn(sky, base));
const corners = bays.flatMap(({ geometry }) => {
  const place = geometry?.getAttribute('position');
  return place ? Array.from({ length: place.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(place, i)) : [];
});
const opened = (at: THREE.Vector3, open: number): THREE.Vector3 => {
  const off = at.clone().sub(pivot), on = off.dot(ahead), far = Math.hypot(on, off.y), turn = Math.atan2(off.y, on) + open;
  return pivot.clone().addScaledVector(axis, off.dot(axis)).addScaledVector(ahead, Math.cos(turn) * far).setY(pivot.y + Math.sin(turn) * far);
};

test('the side trusses are deep at the hinge, fall in one curve to the tip and stand outside the deck', () => {
  const panels = trussPanels(base), heights = panels.slice(0, -1).map(({ high }) => high), steps = heights.slice(1).map((high, i) => (heights[i] ?? high) - high);
  assert.ok(heights[0] === DRAW_TRUSS.heel && Math.abs((heights.at(-1) ?? 0) - DRAW_TRUSS.tip) < 1e-9);
  steps.forEach((step, i) => assert.ok(step > 0 && (i === 0 || step <= (steps[i - 1] ?? 0) + 1e-9), `${i}`));
  panels.slice(1).forEach(({ along }, i) => assert.ok(along - (panels[i]?.along ?? 0) > 6 && along - (panels[i]?.along ?? 0) < 8));
  for (const at of corners) {
    const { progress, lateral } = nearestOn(sky, at.x, at.z, base - 10, SKY.leaps + 6), out = Math.abs(lateral) - railOn(track, progress, lateral > 0 ? 1 : -1);
    assert.ok(progress < SKY.leaps && out > FRAME.rail.behind + 0.2 && out < 2, `${progress} ${lateral}`);
    assert.ok(at.y - floorAt(sky, progress, 0) < DRAW_TRUSS.heel + 0.6);
  }
});

test('at the tip both trusses run out low, so nothing stands beside the planes that leave the ramp', () => {
  for (const at of corners) {
    const { progress } = nearestOn(sky, at.x, at.z, base - 10, SKY.leaps + 6), left = SKY.leaps - progress, high = at.y - floorAt(sky, Math.min(progress, SKY.leaps - 0.01), 0);
    if (left < 7) assert.ok(high < 0.6 + left * 0.25, `${left} ${high}`);
  }
});

test('no member is thinner than a pixel when the leaf stands 250 m away', () => {
  const pixel = metresPerPixel(250, 58, 1080), { chord, post, heelPost, brace, rack } = DRAW_TRUSS;
  for (const size of [...chord.lower, ...chord.upper, ...post, ...heelPost, ...brace, rack.deep, rack.thick]) assert.ok(size > pixel, `${size} of ${pixel}`);
});

test('lying, falling and standing, the trusses stay more than three metres off the rail of the road to the big bridge', () => {
  const { relief } = bridge.track, room = (at: THREE.Vector3): number => {
    const { progress, lateral } = nearestOn(sky, at.x, at.z, base - 14, SKY.leaps + 6);
    if (lateral > 0 || !relief) return Infinity;
    const beside = besideMain(track, progress, lateral);
    return beside.lateral - railOffset(bridge.track, relief, beside.station, 1);
  };
  const gaps = [0, 0.25, 0.5, 0.75, 1].map((share) => Math.min(...corners.map((at) => room(opened(at, share * DRAWBRIDGE.stands)))));
  assert.ok(gaps.every((gap) => gap > 3) && (gaps[0] ?? 0) > 5, `${gaps}`);
});

test('every bay is one indexed geometry with tints, so that it joins the steel of the leaf', () => {
  assert.equal(bays.length, DRAW_TRUSS.bays);
  for (const { geometry, pearls } of bays) {
    assert.ok(geometry?.getIndex() && geometry.getAttribute('color') && geometry.getAttribute('aMember'));
    assert.ok(pearls.length === 0 || pearls.length === DRAW_TRUSS.pearl.every * 2);
  }
});
