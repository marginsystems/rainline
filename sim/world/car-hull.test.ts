import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carHull, firstTouch, HULL, overlapOf, reachAlong, touchingMiddle, wayOut, type CarHull, type Pose } from './car-hull.ts';
import { HULL_SIDES } from './hulls.ts';

const player = carHull('player'), strada = carHull('strada'), MILLIMETRE = 0.001;
const at = (x: number, z: number, yaw = 0): Pose => ({ x, z, yaw });

function edgeOf(hull: CarHull, along: number): number {
  let wide = 0;
  for (const { count, xs, zs } of hull.pieces) {
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count, az = zs[i] ?? 0, bz = zs[j] ?? 0;
      if (az === bz || along < Math.min(az, bz) || along > Math.max(az, bz)) continue;
      wide = Math.max(wide, Math.abs((xs[i] ?? 0) + ((xs[j] ?? 0) - (xs[i] ?? 0)) * (along - az) / (bz - az)));
    }
  }
  return wide;
}

test('every outline is a row of convex pieces that join up from the rear to the front', () => {
  for (const id of Object.keys(HULL_SIDES)) {
    const { pieces, front, rear } = carHull(id);
    for (const { count, xs, zs, nx, nz, reach } of pieces) {
      for (let i = 0; i < count; i++) for (let k = 0; k < count; k++) assert.ok((nx[i] ?? 0) * (xs[k] ?? 0) + (nz[i] ?? 0) * (zs[k] ?? 0) <= (reach[i] ?? 0) + 1e-9, `${id} is dented`);
    }
    for (let i = 1; i < pieces.length; i++) assert.ok(Math.abs((pieces[i - 1]?.highZ ?? 9) - (pieces[i]?.lowZ ?? -9)) < 1e-9, `${id} has a gap at ${i}`);
    assert.ok(front > 2 && rear < -2, id);
  }
  assert.equal(carHull('no such car'), strada);
});

test('two cars side by side touch at their widest point and nowhere before it', () => {
  const widest = player.halfWidth + strada.halfWidth;
  assert.equal(overlapOf(player, at(widest + MILLIMETRE, 0), strada, at(0, 0)), null);
  const found = overlapOf(player, at(widest - 5 * MILLIMETRE, 0), strada, at(0, 0));
  assert.ok(found && Math.abs(found.depth - 5 * MILLIMETRE) < 1e-6, `${found?.depth}`);
  assert.ok(found.nx > 0.999, `${found.nx}`);
});

test('a rounded corner passes where a square one would have hit', () => {
  const nose = strada.rear - player.front + 0.35;
  assert.equal(overlapOf(player, at(strada.halfWidth + 0.55, nose), strada, at(0, 0)), null);
  for (const beside of [0, strada.halfWidth, strada.halfWidth + 0.4]) assert.ok((overlapOf(player, at(beside, nose), strada, at(0, 0))?.depth ?? 0) > 0.03, `${beside}`);
});

test('deep inside another car there is one way out, over the nearest side of the whole car', () => {
  for (let ahead = -2.4; ahead < 2.4; ahead += 0.1) {
    const out = wayOut(player, at(0.3, ahead), strada, at(0, 0));
    assert.ok(out && out.nx > 0.999 && Math.abs(out.depth - (player.halfWidth + strada.halfWidth - 0.3)) < 1e-6, `${ahead}: ${JSON.stringify(out)}`);
  }
  assert.ok((wayOut(player, at(0.3, strada.rear - player.front + 0.5), strada, at(0, 0))?.nz ?? 0) < -0.999);
  assert.equal(wayOut(player, at(strada.halfWidth + 0.55, strada.rear - player.front + 0.35), strada, at(0, 0)), null);
});

test('the outline turns with the car', () => {
  const side = Math.PI / 2;
  assert.ok(Math.abs(reachAlong(strada, side, 1, 0) - strada.front) < 1e-9);
  assert.ok(Math.abs(reachAlong(strada, side, 0, 1) - strada.halfWidth) < 1e-9);
  const across = strada.front + player.halfWidth, wheel = 1.325;
  assert.equal(overlapOf(player, at(across + MILLIMETRE, wheel), strada, at(0, 0, side)), null);
  const found = overlapOf(player, at(across - 3 * MILLIMETRE, wheel), strada, at(0, 0, side));
  assert.ok(found && found.depth < 4 * MILLIMETRE && found.nx > 0.9);
});

test('a car that crosses another within one tick is stopped where it first touches', () => {
  const start = at(0, -8), end = at(0, 8), touch = firstTouch(player, start, end, strada, at(0, 0), at(0, 0));
  assert.ok(touch);
  const z = start.z + (end.z - start.z) * touch.share, gap = strada.rear - player.front - z;
  assert.ok(gap >= -HULL.touch * 2 && gap < 0.03, `${gap}`);
  assert.ok(touch.nz < -0.99, `${touch.nz}`);
  assert.equal(firstTouch(player, at(4, -8), at(4, 8), strada, at(0, 0), at(0, 0)), null);
});

test('the first touch names the side that was hit, not the side with the smallest overlap', () => {
  const touch = firstTouch(player, at(2.6, 0.1), at(1.2, 0.1), strada, at(0, 0), at(0, 0));
  assert.ok(touch && touch.nx > 0.95 && Math.abs(touch.nz) < 0.3);
});

test('the contact point lies on the outline of both cars', () => {
  for (const [x, z, yaw] of [[1.6, -3.9, -0.4], [2.3, 0.8, 0.12], [0.3, -4.4, 0.05], [-2.6, 2.1, 0.7]] as const) {
    const far = at(x * 3, z * 3, yaw), near = at(0, 0, yaw), touch = firstTouch(player, far, near, strada, at(0, 0), at(0, 0));
    assert.ok(touch);
    const here = at(far.x * (1 - touch.share), far.z * (1 - touch.share), yaw), spot = touchingMiddle(player, here, strada, at(0, 0), touch);
    assert.ok(Math.abs(Math.abs(spot.x) - edgeOf(strada, spot.z)) < 0.04 || Math.min(Math.abs(spot.z - strada.front), Math.abs(spot.z - strada.rear)) < 0.35, `${spot.x} ${spot.z}`);
    const dx = spot.x - here.x, dz = spot.z - here.z, across = dx * Math.cos(yaw) - dz * Math.sin(yaw), along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    assert.ok(Math.abs(across) < player.halfWidth + 0.03 && along < player.front + 0.03 && along > player.rear - 0.03, `${across} ${along}`);
  }
});
