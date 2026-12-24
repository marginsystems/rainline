import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLIMB, LAUNCH_CLOCK } from './launch-plan.ts';
import { PAD, planGround, planLanding, planTrail, planVapour, puffAt, PUFFS, type Puff } from './launch-puffs.ts';

const plans: Readonly<Record<string, () => readonly Puff[]>> = { planGround, planTrail, planVapour, planLanding };

test('every plan gives the same smoke each time, with sizes and lives that make sense', () => {
  for (const [name, plan] of Object.entries(plans)) {
    const puffs = plan();
    assert.deepEqual(plan(), puffs, name);
    assert.ok(puffs.length > 10 && puffs.length < 330, `${name} has ${puffs.length}`);
    for (const { from, way, life, size, density, drag } of puffs) {
      assert.ok([...from, ...way, life, ...size, density, drag].every(Number.isFinite));
      assert.ok(life > 1 && size[0] > 0 && size[1] > size[0] && density > 0 && density <= 1 && drag > 0, name);
    }
  }
});

test('steam shoots out of both ends of the flame duct after the engines light', () => {
  const jets = planGround().filter(({ heat }) => heat > 0.58), left = jets.filter(({ way }) => way[0] < 0), right = jets.filter(({ way }) => way[0] > 0);
  assert.equal(jets.length, PUFFS.jets.count);
  assert.ok(left.length > 30 && right.length > 30);
  assert.ok(jets.every(({ born }) => born > LAUNCH_CLOCK.igniteAt));
  assert.ok(Math.max(...left.map(({ way }) => -way[0])) > Math.max(...right.map(({ way }) => way[0])));
});

test('puffs are drawn from far to near and the trail from its far end', () => {
  const ground = planGround(), depth = ground.map(({ from, way }) => from[2] + way[2]);
  assert.ok(depth.every((z, i) => i === 0 || z >= (depth[i - 1] ?? 0)));
  const trail = planTrail();
  assert.ok((trail[0]?.born ?? 0) > (trail.at(-1)?.born ?? 0));
});

test('the trail follows the ship, never runs ahead of it and bends away from the platform', () => {
  const trail = [...planTrail()].reverse(), low = trail[0], high = trail.at(-1);
  assert.ok(low && high);
  assert.ok(trail.every(({ born }) => born > 0 && born < LAUNCH_CLOCK.calm));
  assert.ok(Math.hypot(low.from[0], low.from[2]) < 1 && low.from[1] < PAD.base + 20);
  assert.ok(Math.hypot(high.from[0], high.from[2]) > CLIMB.most * 0.5);
});

test('no puff sinks under its floor, none is there before its birth or after its end', () => {
  for (const puff of [...planGround(), ...planLanding()]) {
    assert.equal(puffAt(puff, puff.born - 0.01, [0, 0, 3]), null);
    assert.equal(puffAt(puff, puff.born + puff.life + 0.01, [0, 0, 3]), null);
    for (const share of [0.02, 0.3, 0.9]) assert.ok((puffAt(puff, puff.born + puff.life * share, [0, 0, 3])?.at[1] ?? -Infinity) > puff.floor);
  }
});

test('the trail is one ribbon: seconds after the ship has passed no gap is wider than its smoke', () => {
  const places = planTrail().map((puff) => puffAt(puff, puff.born + 4, [0, 0, 3])).filter((place) => place !== null);
  places.forEach(({ at, size }, i) => {
    const next = places[i + 1];
    if (next) assert.ok(Math.hypot(at[0] - next.at[0], at[1] - next.at[1], at[2] - next.at[2]) < (size + next.size) / 2, `gap at ${i}`);
  });
});

test('tank vapour is a steady stream: at any moment every vent has puffs of all ages', () => {
  const all = planVapour(), vents = [...new Set(all.map(({ from }) => from.join(' ')))];
  assert.ok(vents.length > 4);
  for (const vent of vents) for (const clock of [0, 3.3, 71]) {
    const ages = all.filter(({ from }) => from.join(' ') === vent).map(({ born, life }) => (clock - born) / life % 1).sort((a, b) => a - b);
    assert.ok(ages.every((age, i) => age - (ages[i - 1] ?? 0) < 0.2));
  }
});

test('the billows come in many sizes, a few of them huge, so the cloud is no heap of equal lumps', () => {
  const sizes = planGround().filter(({ heat }) => heat > 0.58).map(({ size }) => size[1]).sort((a, b) => a - b), at = (share: number): number => sizes[Math.floor(share * (sizes.length - 1))] ?? 0;
  assert.ok(at(0.9) > at(0.1) * 1.8);
  assert.ok(at(0.5) < (at(0) + at(1)) / 2);
});
