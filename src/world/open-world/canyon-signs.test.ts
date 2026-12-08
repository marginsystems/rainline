import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad, roadSample } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { bendsOf, CANYON_SIGNS, planCanyonSigns, turnOver } from './canyon-signs.ts';

const world = buildWorld(MALIBU);
const canyon = world.roads.find((road) => road.kind === 'canyon');

test('the canyon road has bends both ways', () => {
  assert.ok(canyon);
  const bends = bendsOf(canyon);
  assert.ok(bends.length >= 4, `${bends.length} bends`);
  assert.ok(bends.some((bend) => bend.right) && bends.some((bend) => !bend.right));
  for (const bend of bends) assert.ok(bend.to > bend.from);
});

test('curve signs stand off the asphalt, face oncoming drivers and warn both ways', () => {
  assert.ok(canyon);
  const signs = planCanyonSigns(world);
  assert.ok(signs.length >= 4, `${signs.length} signs`);
  assert.ok(signs.some((sign) => sign.right) && signs.some((sign) => !sign.right));
  for (const sign of signs) {
    assert.ok(!onAnyRoad(world.index, sign.x, sign.z, CANYON_SIGNS.roadMargin));
    let nearest = roadSample(canyon, 0), best = Infinity;
    for (let i = 0; i < canyon.samples.length; i++) {
      const sample = roadSample(canyon, i);
      const d = Math.hypot(sample.x - sign.x, sample.z - sign.z);
      if (d < best) { best = d; nearest = sample; }
    }
    assert.ok(Math.abs(best - (canyon.halfWidth + CANYON_SIGNS.setback)) < 1.5, `sign ${best.toFixed(2)} m from the centreline`);
    const facing = [Math.sin(sign.yaw), Math.cos(sign.yaw)] as const;
    assert.ok(Math.abs(facing[0] * nearest.tx + facing[1] * nearest.tz) > 0.8, 'the face is turned along the road');
  }
  assert.deepEqual(planCanyonSigns(world), signs);
});

test('each arrow points the way the road bends ahead of the driver who reads it', () => {
  assert.ok(canyon);
  for (const sign of planCanyonSigns(world)) {
    const forward = [-Math.sin(sign.yaw), -Math.cos(sign.yaw)] as const;
    let index = 0, best = Infinity;
    for (let i = 0; i < canyon.samples.length; i++) {
      const sample = roadSample(canyon, i);
      const d = Math.hypot(sample.x - sign.x, sample.z - sign.z);
      if (d < best) { best = d; index = i; }
    }
    const here = roadSample(canyon, index);
    const travel = Math.sign(forward[0] * here.tx + forward[1] * here.tz);
    let strongest = 0;
    for (let ahead = 20; ahead <= CANYON_SIGNS.lead[1] + 60; ahead += 5) {
      const turn = turnOver(canyon, here.s + travel * ahead) * travel;
      if (Math.abs(turn) > Math.abs(strongest)) strongest = turn;
    }
    assert.equal(strongest > 0, sign.right);
  }
});

test('the drawn sign faces ship', () => {
  for (const url of [CANYON_SIGNS.curveUrl, CANYON_SIGNS.speedUrl]) assert.ok(existsSync(new URL(`../../../public/${url}`, import.meta.url)));
});
