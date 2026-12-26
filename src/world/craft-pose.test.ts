import assert from 'node:assert/strict';
import { test } from 'node:test';
import { craftParts, freshParts, type CraftParts } from '../../sim/mirage/craft.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { CRAFT, CRAFT_BEATS, CRAFT_NODES, craftFolded, foldWheel, freshPose, LEVEL, MATRIX, onFin, ownShare, poseCraft, settled, WING_LINES, type CraftTrim, type Point } from './craft-pose.ts';

const ALL: CraftParts = { wheels: 1, tail: 1, wings: 1, jet: 1, hull: 1 };
const PARTS = ['wheels', 'tail', 'wings', 'jet', 'hull'] as const;
const slotOf = (name: string): number => {
  const slot = CRAFT_NODES.findIndex((node) => node.name === name);
  assert.ok(slot >= 0, `no node ${name}`);
  return slot;
};
const posed = (parts: CraftParts, thrust = 0.35, trim: CraftTrim = LEVEL): Float32Array => {
  const pose = freshPose();
  poseCraft(parts, thrust, trim, pose);
  return pose;
};
const cell = (pose: Float32Array, name: string, i: number): number => pose[slotOf(name) * MATRIX + i] ?? Number.NaN;
const moved = (pose: Float32Array, name: string, [x, y, z]: Point): number[] => [0, 1, 2].map((k) => cell(pose, name, k) * x + cell(pose, name, 4 + k) * y + cell(pose, name, 8 + k) * z + cell(pose, name, 12 + k));
const apart = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((value, i) => value - (b[i] ?? Number.NaN)));
const only = (part: keyof CraftParts, share: number): CraftParts => ({ ...freshParts(), [part]: share });

test('every part has its own name and the right one mirrors the left one', () => {
  assert.equal(new Set(CRAFT_NODES.map(({ name }) => name)).size, CRAFT_NODES.length);
  for (const { name, side, pivot } of CRAFT_NODES.filter((node) => node.side === 1)) {
    const other = CRAFT_NODES[slotOf(`${name.slice(0, -1)}R`)];
    assert.equal(side, 1);
    assert.equal(other?.side, -1);
    assert.ok(other && apart(other.pivot, [-pivot[0], pivot[1], pivot[2]]) < 1e-12);
  }
});

test('a car has nothing of the kit, and a part that starts brings only its own group', () => {
  assert.ok(craftFolded(freshParts()));
  assert.ok(posed(freshParts()).every((value) => value === 0));
  for (const part of PARTS) {
    const pose = posed(only(part, 0.01));
    assert.ok(!craftFolded(only(part, 0.01)));
    for (const [slot, node] of CRAFT_NODES.entries()) assert.equal(pose[slot * MATRIX + 15], node.part === part ? 1 : 0, node.name);
  }
});

test('with everything out each part stands where it was built', () => {
  const pose = posed({ ...ALL, wings: 0 }), plane = posed(ALL);
  for (const { name, part, pivot } of CRAFT_NODES) {
    if (part === 'wings' || /^(Petal|Seal)/.test(name)) continue;
    assert.ok(apart(moved(pose, name, pivot), pivot) < 1e-6, name);
    assert.ok(Math.abs(cell(pose, name, 0) - 1) < 1e-6 && Math.abs(cell(pose, name, 5) - 1) < 1e-6, name);
  }
  for (const name of ['WingInnerL', 'WingOuterL', 'WingletR', 'FlapR']) assert.ok(apart(moved(plane, name, [2, 1, -1]), [2, 1, -1]) < 1e-6, name);
});

test('no part is bent, stretched or turned inside out on the way, only a fin is shorter while it hides', () => {
  for (let share = 0.02; share <= 1; share += 0.02) {
    const pose = posed({ wheels: share, tail: share, wings: share, jet: share, hull: share }, share, { steer: 0.7, climb: -0.4 });
    for (const { name } of CRAFT_NODES) {
      if (share < CRAFT_BEATS.tail.rise[1] + CRAFT_BEATS.lag && /^(Fin|Rudder|LampTail)/.test(name)) continue;
      const [a, b, c] = [0, 4, 8].map((at) => [0, 1, 2].map((k) => cell(pose, name, at + k)));
      if (!a || !b || !c) throw new Error(name);
      const dot = (u: number[], v: number[]): number => u.reduce((sum, value, i) => sum + value * (v[i] ?? 0), 0), cross = [0, 1, 2].map((i) => (a[(i + 1) % 3] ?? 0) * (b[(i + 2) % 3] ?? 0) - (a[(i + 2) % 3] ?? 0) * (b[(i + 1) % 3] ?? 0));
      for (const [u, v, wanted] of [[a, a, 1], [b, b, 1], [c, c, 1], [a, b, 0], [b, c, 0], [a, c, 0], [cross, c, 1]] as const) assert.ok(Math.abs(dot(u, v) - wanted) < 1e-5, `${name} at ${share}`);
    }
  }
});

test('a fin keeps its tip under the deck and pulls its foot up while it is folded', () => {
  const { fin } = CRAFT, foot = onFin(0, fin.trail[0]), tip = onFin(fin.height, fin.trail[1]), tall = (share: number): number => apart(moved(posed(only('tail', share)), 'FinL', foot), moved(posed(only('tail', share)), 'FinL', tip));
  const [, y = 0] = moved(posed(only('tail', 0.001)), 'FinL', tip);
  assert.ok(Math.abs(y - (tip[1] + fin.down[1])) < 1e-6);
  assert.ok(Math.abs(tall(1) - apart(foot, tip)) < 1e-6 && tall(0.001) < tall(1) - 0.1);
});

test('nothing jumps, neither over the whole way nor while one group moves alone', () => {
  const far: Point = [1, 1, 1], before = { pose: freshPose(), parts: freshParts() };
  const follow = (parts: CraftParts, most: number, where: string): void => {
    const pose = posed(parts, parts.jet, { steer: parts.wheels - 0.5, climb: 0.5 - parts.tail });
    for (const { name, part, pivot } of CRAFT_NODES) {
      if (before.parts[part] === 0 || parts[part] === 0) continue;
      const spot: Point = [pivot[0] + far[0], pivot[1] + far[1], pivot[2] + far[2]];
      assert.ok(apart(moved(pose, name, spot), moved(before.pose, name, spot)) < most, `${name} ${where}`);
    }
    before.pose.set(pose);
    Object.assign(before.parts, parts);
  };
  for (let along = SKY.leaps - 2; along < SKY.wheels + 70; along += 0.05) follow(craftParts(along, freshParts()), 0.12, `at ${along}`);
  for (const part of PARTS) {
    Object.assign(before.parts, freshParts());
    for (let share = 0; share <= 1; share += 0.001) follow(only(part, share), 0.12, `${part} ${share}`);
  }
});

test('left and right do the same thing a moment apart', () => {
  assert.ok(Math.abs(ownShare(0.5, 1) - ownShare(0.5, -1) - CRAFT_BEATS.lag) < 1e-12);
  assert.deepEqual([ownShare(0, 1), ownShare(0, -1), ownShare(1, 1), ownShare(1, -1)], [0, 0, 1, 1]);
  const pose = posed(ALL, 0.35, { steer: 0.6, climb: 0.3 }), other = posed(ALL, 0.35, { steer: -0.6, climb: 0.3 });
  for (const name of ['Aileron', 'Rudder', 'Canard', 'WaterJet']) {
    const [x = 0, ...rest] = moved(pose, `${name}L`, [1.5, 0.4, -2]);
    assert.ok(apart([-x, ...rest], moved(other, `${name}R`, [-1.5, 0.4, -2])) < 1e-6, name);
  }
});

test('a turn to the left lifts the left aileron and swings the rudders and the jets to the left', () => {
  const pose = posed(ALL, 0.35, { steer: 1, climb: 0 }), behind: Point = [WING_LINES.aileron[0][0], WING_LINES.aileron[0][1], -0.9];
  assert.ok((moved(pose, 'AileronL', behind)[1] ?? 0) > behind[1] + 0.03);
  assert.ok((moved(pose, 'AileronR', [-behind[0], behind[1], behind[2]])[1] ?? 0) < behind[1] - 0.03);
  assert.ok((moved(pose, 'RudderL', [0.8, 1.3, -2.2])[0] ?? 0) > 0.82);
  assert.ok((moved(pose, 'WaterJetL', [0.25, 0.05, -2.3])[0] ?? 0) > 0.3);
  assert.ok((moved(posed(ALL, 0.35, { steer: 0, climb: 1 }), 'CanardL', [1.3, 0.77, 1.7])[1] ?? 0) > 0.8);
});

test('the outer panel stays on the inner one until the blade stands out at the side', () => {
  const { wing } = CRAFT, tip: Point = [wing.stations[3][0], wing.stations[3][1], 0], open = (share: number): number => apart(moved(posed(only('wings', share)), 'WingOuterL', tip), moved(posed(only('wings', share)), 'WingInnerL', tip));
  for (let share = 0.01; share <= 1; share += 0.01) {
    const pose = posed(only('wings', share)), beside = cell(pose, 'WingYokeL', 12);
    if (open(share) < open(0.01) - 0.02) assert.ok(beside > -0.03 && Math.abs(cell(pose, 'WingInnerL', 2)) < 0.1, `the inner panel lacks ${beside} m at ${share}`);
  }
});

test('the folded blade lies inside the body and leaves it sideways', () => {
  const { wing } = CRAFT, pose = posed(only('wings', 0.001)), [x = 0] = moved(pose, 'LampWingL', CRAFT.lamps.wing.at);
  assert.ok(x < 0.92, `the lamp of the folded wing is ${x} m out`);
  assert.ok(Math.abs(cell(pose, 'WingYokeL', 12) + wing.swing.slide) < 1e-6);
  assert.ok((moved(posed(only('wings', 0.4)), 'WingInnerL', wing.hinge)[0] ?? 0) > 2.5);
});

test('every ram stays on both of its pins and its rod stays in line', () => {
  const { rams } = WING_LINES, { arms } = CRAFT.sponson;
  for (let share = 0.02; share <= 1; share += 0.02) {
    const wings = posed(only('wings', share)), hull = posed(only('hull', share));
    for (const place of ['Front', 'Rear'] as const) {
      const { body, rod } = rams[place], arm = arms[place];
      assert.ok(apart(moved(wings, `FoldRam${place}L`, body), moved(wings, 'WingInnerL', body)) < 1e-5);
      assert.ok(apart(moved(wings, `FoldRod${place}L`, rod), moved(wings, 'WingOuterL', rod)) < 1e-5);
      assert.ok(apart(moved(hull, `Arm${place}L`, arm.body), arm.body) < 1e-5);
      assert.ok(apart(moved(hull, `ArmRod${place}L`, arm.rod), moved(hull, 'SponsonL', arm.rod)) < 1e-5);
      for (const [pose, first, second] of [[wings, `FoldRam${place}L`, `FoldRod${place}L`], [hull, `Arm${place}L`, `ArmRod${place}L`]] as const) for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) assert.ok(Math.abs(cell(pose, first, k) - cell(pose, second, k)) < 1e-6);
    }
  }
});

test('a part swings a little past its place and settles exactly on it', () => {
  const beat = [0, 1] as const, values = Array.from({ length: 101 }, (_, i) => settled(i / 100, beat, 0.02));
  assert.equal(values[0], 0);
  assert.ok(Math.abs((values.at(-1) ?? 0) - 1) < 1e-12);
  assert.ok(Math.max(...values) > 1.01 && Math.max(...values) < 1.021);
});

test('the nozzle opens with the thrust', () => {
  const tip = (thrust: number): number => moved(posed(ALL, thrust), 'Petal0', [0, CRAFT.jet.at[1] + CRAFT.jet.petals.hinge[0] - 0.04, CRAFT.jet.petals.hinge[1] - CRAFT.jet.petals.length])[1] ?? 0;
  assert.ok(tip(1) > tip(0.5) && tip(0.5) > tip(0));
});

test('the wheels lie down flat, tucked in and mirrored', () => {
  const into = { turn: 0, inward: 0, up: 0 }, rest = { ...foldWheel(0, 1, into) }, left = { ...foldWheel(1, 1, into) }, right = { ...foldWheel(1, -1, into) };
  for (const value of Object.values(rest)) assert.ok(Math.abs(value) < 1e-12);
  assert.ok(Math.abs(left.turn + Math.PI / 2) < 1e-6 && Math.abs(right.turn - Math.PI / 2) < 1e-6);
  assert.deepEqual([left.inward, left.up], [right.inward, right.up]);
  assert.ok(left.inward > 0.2);
});
