import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { railOffset } from '../../../sim/relief.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { DRAWBRIDGE } from './draw-plan.ts';
import { buildTowers, DRAW_TOWER } from './draw-tower.ts';
import { buildTruss, DRAW_TRUSS } from './draw-truss.ts';
import { acrossOn, alongOn, besideMain, DECK, nearestOn, railOn, rampSections, spotOn, waysOf } from './way-deck.ts';

interface Local {
  readonly on: number;
  readonly out: number;
  readonly y: number;
}

const { track } = BAKE_WORLD, { sky: { track: sky }, bridge } = waysOf(track), base = rampSections(track).find(({ to }) => to > SKY.climbs)?.from ?? 0;
const bays = buildTruss(track, base), towers = buildTowers(track, base), pivot = new THREE.Vector3(...spotOn(sky, base, 0)), axis = new THREE.Vector3(...acrossOn(sky, base)), ahead = new THREE.Vector3(...alongOn(sky, base));
const { drum, rack, pinion } = DRAW_TRUSS, { out: [inner], bearing } = DRAW_TOWER;

const cornersOf = (parts: readonly (THREE.BufferGeometry | null)[]): THREE.Vector3[] => parts.flatMap((part) => {
  const place = part?.getAttribute('position');
  return place ? Array.from({ length: place.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(place, i)) : [];
});
const triangles = (parts: readonly (THREE.BufferGeometry | null)[]): number => parts.reduce((sum, part) => sum + (part?.getIndex()?.count ?? 0) / 3, 0);
const local = (at: THREE.Vector3): Local => {
  const off = at.clone().sub(pivot);
  return { on: off.dot(ahead), out: Math.abs(off.dot(axis)) - railOn(track, base, 1), y: off.y };
};
const opened = ({ on, out, y }: Local, open: number): Local => {
  const far = Math.hypot(on, y), turn = Math.atan2(y, on) + open;
  return { on: Math.cos(turn) * far, out, y: Math.sin(turn) * far };
};
const standing = cornersOf(towers.parts), here = standing.map(local), leaf = cornersOf(bays.map(({ geometry }) => geometry)).map(local);
const steps = Array.from({ length: 25 }, (_, k) => k / 24 * DRAWBRIDGE.stands);

test('nothing of the towers reaches over the road, and the turning leaf passes them with a gap', () => {
  const between = 1.7, atPinion = ({ on, y }: Local): boolean => Math.hypot(on - Math.cos(pinion.angle) * pinion.away, y - Math.sin(pinion.angle) * pinion.away) < pinion.radius + 0.01, above = here.filter(({ y }) => y > 0);
  const front = Math.max(...here.map(({ on }) => on)), back = Math.min(...here.map(({ on }) => on)), roof = Math.max(...here.filter(({ out }) => out < inner + 0.2).map(({ y }) => y));
  for (const at of above) {
    const { on, out, y } = at, bears = Math.hypot(on, y) < bearing.radius + 0.01 && out > inner - bearing.thick - 0.01;
    assert.ok(out > DECK.ledge && (out > between + 0.03 || bears || atPinion(at)), `${on} ${out} ${y}`);
  }
  for (const open of steps) for (const at of leaf) {
    const { on, out, y } = opened(at, open), far = Math.hypot(on, y);
    if (far < drum.hub[0] + 0.01 || on > front || on < back || y > roof) continue;
    assert.ok(out < (far < bearing.radius ? inner - bearing.thick : between - 0.03), `${on} ${out} ${y} at ${open}`);
  }
});

test('the pinion meshes with the toothed rack at every angle and touches nothing else of the leaf', () => {
  const reach = rack.radius + rack.deep / 2 + rack.tooth[1], place = bays[0]?.geometry?.getAttribute('position'), index = bays[0]?.geometry?.getIndex(), [on, y] = [Math.cos(pinion.angle) * pinion.away, Math.sin(pinion.angle) * pinion.away];
  assert.ok(pinion.away - pinion.radius < reach && pinion.away - pinion.radius > reach - rack.tooth[1]);
  assert.ok(pinion.angle > rack.from + DRAWBRIDGE.stands && pinion.angle < rack.to);
  assert.ok(place && index);
  const corner = (i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(place, index.getX(i));
  for (let i = 0; i < index.count; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) for (let part = 0; part < 12; part++) {
    const at = local(corner(i + a).lerp(corner(i + b), part / 12));
    if (Math.hypot(at.on, at.y) < reach + 0.01) continue;
    for (const open of steps) {
      const spot = opened(at, open);
      assert.ok(Math.hypot(spot.on - on, spot.y - y) > pinion.radius, `${at.on} ${at.y} at ${open}`);
    }
  }
});

test('the towers keep clear of the road to the big bridge', () => {
  const { relief } = bridge.track, room = (at: THREE.Vector3): number => {
    const { progress, lateral } = nearestOn(sky, at.x, at.z, base - 12, base + 12);
    if (lateral > 0 || !relief) return Infinity;
    const beside = besideMain(track, progress, lateral);
    return beside.lateral - railOffset(bridge.track, relief, beside.station, 1);
  };
  const body = Math.min(...standing.filter(({ y }) => y > -1 && y < DRAW_TOWER.house.high).map(room)), roof = Math.min(...standing.filter(({ y }) => y >= DRAW_TOWER.house.high).map(room));
  assert.ok(body > 1.3, `${body}`);
  assert.ok(roof > 1, `${roof}`);
});

test('each tower carries a red lamp on its mast, two work lamps and an amber one that blinks in turn, all on a fitting', () => {
  const { lamps } = towers, highest = Math.max(...standing.map(({ y }) => y));
  assert.equal(lamps.length, 8);
  assert.ok(highest > 9 && highest < 13, `${highest}`);
  assert.deepEqual(lamps.flatMap(({ beat }) => beat ?? []), [0, 0.5]);
  for (const { at } of lamps) {
    const spot = new THREE.Vector3(...at), away = Math.min(...standing.map((corner) => corner.distanceTo(spot)));
    assert.ok(away < 0.35 && local(spot).out > DECK.ledge, `${away}`);
  }
});

test('trusses and towers together stay a small part of the picture', () => {
  assert.ok(triangles(bays.map(({ geometry }) => geometry)) + triangles(towers.parts) < 14000);
});
