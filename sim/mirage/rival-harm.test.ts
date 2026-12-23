import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carHull } from '../world/car-hull.ts';
import { freshHarm, HARM, hurt, mendHarm, slowdown, steamOf } from './rival-harm.ts';

const hull = carHull('strada'), REAR = { x: 0.75, z: -1.9, nx: -0.5, nz: 0.85, sliding: 2 }, DOOR = { x: 1.05, z: 0.2, nx: -1, nz: 0, sliding: 0 };

test('a rub only scratches the paint', () => {
  const harm = freshHarm();
  hurt(harm, hull, { ...DOOR, force: 0.9, sliding: 12 });
  assert.equal(harm.dents.length, 1);
  assert.equal(harm.dents[0]?.depth, 0);
  assert.ok((harm.dents[0]?.scuff ?? 0) > 0.2);
  assert.deepEqual([harm.total, steamOf(harm), slowdown(harm), ...harm.lamps], [0, 0, 1, 0, 0, 0, 0]);
});

test('a hit leaves a dent where it landed, pushed inwards, and a harder one a deeper dent', () => {
  const soft = freshHarm(), hard = freshHarm();
  hurt(soft, hull, { ...DOOR, force: 3 });
  hurt(hard, hull, { ...DOOR, force: 12 });
  const [a] = soft.dents, [b] = hard.dents;
  assert.ok(a && b && a.x === DOOR.x && a.z === DOOR.z && a.nx === -1);
  assert.ok(b.depth > a.depth * 2 && b.depth <= HARM.dent.depth[1] && b.radius > a.radius, `${a.depth} ${b.depth}`);
});

test('a hit on a rear corner breaks that lamp and no other, and loosens the bumper on that side', () => {
  const harm = freshHarm();
  hurt(harm, hull, { ...REAR, force: 9 });
  const [frontLeft, frontRight, rearLeft, rearRight] = harm.lamps;
  assert.ok(rearLeft > 0.9, `${rearLeft}`);
  assert.deepEqual([frontLeft, frontRight, rearRight], [0, 0, 0]);
  assert.ok(harm.bumper.rear > 0.2 && harm.bumper.front === 0 && harm.bumper.side === 1);
});

test('big hits add up to steam, a loose cover and a little less speed', () => {
  const harm = freshHarm();
  let speed = slowdown(harm);
  for (let i = 0; i < 6; i++) {
    hurt(harm, hull, { ...REAR, z: REAR.z + i * 0.5, force: 11 });
    assert.ok(slowdown(harm) <= speed);
    speed = slowdown(harm);
  }
  assert.equal(harm.total, 1);
  assert.ok(steamOf(harm) === 1 && harm.cover === 1 && Math.abs(speed - (1 - HARM.slowest)) < 1e-9, `${speed}`);
});

test('a full table gives up its slightest mark, and only for a worse one', () => {
  const harm = freshHarm(), blow = { x: -1, z: 0, nx: 1, nz: 0, sliding: 0 }, worn = { x: 1, z: 0.8, nx: -1, nz: 0, depth: 0.01, radius: 0.3, scuff: 0.9, serial: 0 };
  for (let i = 0; i < HARM.slots; i++) harm.dents.push(i === 2 ? worn : { ...worn, z: 2 - i * 0.6, depth: 0.06 });
  hurt(harm, hull, { ...blow, force: HARM.dent.from });
  assert.ok(harm.dents.includes(worn));
  hurt(harm, hull, { ...blow, force: HARM.dent.full });
  assert.ok(!harm.dents.includes(worn) && harm.dents[2]?.x === blow.x && harm.dents.length === HARM.slots);
});

test('the table of dents stays small, keeps the deepest ones, and a restart clears it', () => {
  const harm = freshHarm();
  hurt(harm, hull, { ...DOOR, force: 13 });
  for (let i = 0; i < 40; i++) hurt(harm, hull, { x: i % 2 ? 1 : -1, z: -2 + (i % 20) * 0.2, nx: i % 2 ? -1 : 1, nz: 0, force: 2 + (i % 5) * 0.4, sliding: 0 });
  assert.equal(harm.dents.length, HARM.slots);
  assert.ok(harm.dents.some(({ depth }) => depth > HARM.dent.depth[1] * 0.9));
  mendHarm(harm);
  assert.deepEqual([harm.dents.length, harm.total, harm.cover, harm.bumper.rear, ...harm.lamps], [0, 0, 0, 0, 0, 0, 0, 0]);
});
