import assert from 'node:assert/strict';
import { test } from 'node:test';
import { craftParts, freshParts, type CraftParts } from '../../sim/mirage/craft.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { HOW_OPEN, KIT_SLOTS, LID_LIST, LID_NODES, LIDS, lidSlot, moveLid, openingOf, poseLids, TAUT_SLOT, tautAt, type LidFrame } from './craft-lids.ts';
import { CRAFT_BEATS, CRAFT_NODES, MATRIX, type Point } from './craft-pose.ts';

const FRAME: LidFrame = { at: [0, 0, 0], x: [-1, 0, 0], y: [0, 0, -1], z: [0, -1, 0] }, frames = new Map(LID_LIST.map(({ name }) => [name, FRAME]));
const posed = (parts: CraftParts): Float32Array => {
  const pose = new Float32Array(KIT_SLOTS * MATRIX);
  poseLids(parts, frames, pose);
  return pose;
};
const shown = (pose: Float32Array, name: string): boolean => pose[lidSlot(name) * MATRIX + 15] === 1;
const placed = (pose: Float32Array, name: string, [x, y, z]: Point): Point => {
  const cell = (i: number): number => pose[lidSlot(name) * MATRIX + i] ?? Number.NaN, axis = (k: number): number => cell(k) * x + cell(4 + k) * y + cell(8 + k) * z + cell(12 + k);
  return [axis(0), axis(1), axis(2)];
};
const apart = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the lids and their openings come after the machine and are drawn only while they are open', () => {
  assert.equal(new Set(LID_NODES).size, LID_LIST.length * 2);
  assert.equal(lidSlot(LID_NODES[0] ?? ''), CRAFT_NODES.length);
  assert.ok(posed(freshParts()).every((value) => value === 0));
  const open = posed({ wheels: 1, tail: 1, wings: 1, jet: 1, hull: 0 });
  for (const name of LID_NODES) assert.ok(shown(open, name), name);
});

test('a lid never moves in one frame, neither when it starts nor when it is back', () => {
  const free: Point = [0.1, -0.35, 0];
  for (const [from, to] of [[SKY.leaps - 4, SKY.crosses], [SKY.crosses, SKY.merges]] as const) {
    let before = posed(craftParts(from, freshParts()));
    for (let along = from; along < to; along += 0.05) {
      const pose = posed(craftParts(along, freshParts()));
      for (const { name } of LID_LIST) {
        const was = shown(before, name) ? placed(before, name, free) : free, is = shown(pose, name) ? placed(pose, name, free) : free;
        assert.ok(apart(was, is) < 0.03, `${name} at ${along.toFixed(2)}: ${apart(was, is)}`);
      }
      before = pose;
    }
  }
});

test('every lid has an opening of its own that comes and goes with it and darkens without a jump', () => {
  const howOpen = (pose: Float32Array, name: string): number => pose[lidSlot(openingOf(name)) * MATRIX + HOW_OPEN] ?? Number.NaN;
  let before = posed(craftParts(SKY.leaps - 4, freshParts()));
  for (let along = SKY.leaps - 4; along < SKY.merges; along += 0.05) {
    const pose = posed(craftParts(along, freshParts()));
    for (const { name } of LID_LIST) {
      const was = howOpen(before, name), is = howOpen(pose, name);
      assert.equal(shown(pose, name), shown(pose, openingOf(name)), `${name} at ${along.toFixed(2)}`);
      assert.ok(is >= 0 && is <= 1 && Math.abs(is - was) < 0.06, `${name} at ${along.toFixed(2)}: ${was} to ${is}`);
    }
    before = pose;
  }
  const open = posed({ wheels: 1, tail: 0.25, wings: 1, jet: 1, hull: 0 });
  for (const { name } of LID_LIST) assert.ok(howOpen(open, name) > 0.99, name);
});

test('the taut fender comes and goes with the machine without a jump and is whole while anything stands far out', () => {
  let before = 0;
  for (let along = SKY.leaps - 4; along < SKY.merges; along += 0.05) {
    const parts = craftParts(along, freshParts()), pose = posed(parts), share = pose[TAUT_SLOT * MATRIX + HOW_OPEN] ?? Number.NaN;
    assert.ok(share >= 0 && share <= 1 && Math.abs(share - before) < 0.06, `${along.toFixed(2)}: ${before} to ${share}`);
    assert.equal(share > 0, pose[TAUT_SLOT * MATRIX + 15] === 1);
    if (Object.values(parts).some((part) => part > LIDS.taut.by[1])) assert.equal(share, 1);
    before = share;
  }
  assert.equal(tautAt(freshParts()), 0);
  assert.equal(before, 0);
});

test('an opening rises as one piece along the way its lid opens', () => {
  const pose = posed({ wheels: 1, tail: 0.25, wings: 1, jet: 1, hull: 0 }), { y } = FRAME;
  for (const { name } of LID_LIST) for (const free of [[0, 0, 0], [0.3, 0.02, -0.2]] as const) {
    const [px, py, pz] = placed(pose, openingOf(name), free);
    assert.ok(apart([px, py, pz], [free[0] + y[0] * LIDS.raised, free[1] + y[1] * LIDS.raised, free[2] + y[2] * LIDS.raised]) < 1e-4, name);
  }
});

test('a lid that has not left its seat is not drawn, the car itself is there', () => {
  assert.ok(posed({ wheels: 1e-3, tail: 1e-3, wings: 1e-3, jet: 1e-3, hull: 0 }).every((value) => value === 0));
});

test('the lids are open before the parts behind them come through', () => {
  const { wings, tail, jet } = CRAFT_BEATS, { sill, leafIn, leafOut, visor, tailDoor } = LIDS;
  const at = (beat: readonly [number, number], share: number): number => beat[0] + (beat[1] - beat[0]) * share;
  assert.ok(moveLid('Sill', at(wings.swing, 0.2)).turn > sill.open * 0.8);
  for (const [kind, { open }] of [['LeafIn', leafIn], ['LeafOut', leafOut]] as const) assert.ok(moveLid(kind, at(tail.rise, 0.3)).turn > open * 0.9, kind);
  assert.ok(moveLid('Visor', at(jet.collar, 0.4)).turn > visor.open * 0.9);
  assert.ok(moveLid('TailDoor', at(jet.collar, 0.65)).turn > tailDoor.open * 0.9);
});

test('the leaves of the deck lie down again beside the fin and the door of the sill swings half shut', () => {
  for (const kind of ['LeafIn', 'LeafOut'] as const) {
    const { turn, lift, slide } = moveLid(kind, 1);
    assert.ok(Math.abs(turn) < 1e-6 && lift > 0.01 && slide < -0.03, kind);
  }
  assert.ok(Math.abs(moveLid('Sill', 1).turn - LIDS.sill.rest) < 1e-6);
});

test('a door and a visor stand at the same angle on every car, however its body leans', () => {
  for (const lean of [-12, 0, 11]) {
    assert.ok(Math.abs(moveLid('Sill', 0.4, lean).turn + lean - LIDS.sill.open) < 1e-6);
    assert.ok(Math.abs(moveLid('Sill', 1, lean).turn + lean - LIDS.sill.rest) < 1e-6);
    assert.ok(Math.abs(moveLid('Visor', 1, lean).turn + lean - LIDS.visor.open) < 1e-6);
    assert.ok(moveLid('Sill', 0, lean).turn === 0 && moveLid('Visor', 0, lean).turn === 0);
  }
  const tilted = (lean: number): LidFrame => ({ at: [0, 0, 0], x: [-1, 0, 0], y: [0, Math.sin(lean), -Math.cos(lean)], z: [0, -Math.cos(lean), -Math.sin(lean)] }), ends = [-0.2, 0, 0.4].map((lean) => {
    const pose = new Float32Array(KIT_SLOTS * MATRIX), { z } = tilted(lean);
    poseLids({ wheels: 1, tail: 1, wings: 1, jet: 1, hull: 0 }, new Map(LID_LIST.map(({ name }) => [name, tilted(lean)])), pose);
    const [, y, back] = placed(pose, 'Visor', z), [, from, behind] = placed(pose, 'Visor', [0, 0, 0]);
    return Math.atan2(y - from, behind - back);
  });
  for (const end of ends) assert.ok(Math.abs(end - (LIDS.visor.open - 90) * Math.PI / 180) < 1e-6, `${ends}`);
});
