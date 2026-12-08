import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { CURB_SIGNS, chunkSigns, pickVariant, planCurbSigns } from './curb-signs.ts';

const world = buildWorld(MALIBU);
const signs = planCurbSigns(world);

test('curbside signs line the town streets with every variant', () => {
  assert.ok(signs.length >= 40);
  for (let variant = 0; variant < CURB_SIGNS.variants; variant++) assert.ok(signs.some((sign) => sign.variant === variant));
});

test('signs keep apart and clear of lamp posts', () => {
  for (const [index, sign] of signs.entries()) {
    for (const other of signs.slice(index + 1)) assert.ok(Math.hypot(other.x - sign.x, other.z - sign.z) >= CURB_SIGNS.minSpacing);
    for (const lamp of world.lampPosts) assert.ok(Math.hypot(lamp.x - sign.x, lamp.z - sign.z) >= CURB_SIGNS.lampClearance);
  }
});

test('faces turn toward oncoming traffic on the near lane', () => {
  for (const sign of signs) {
    const road = world.roads.filter((candidate) => candidate.kind === 'street')
      .map((candidate) => ({ candidate, offset: Math.min(...candidate.samples.map((sample) => Math.hypot(sample.x - sign.x, sample.z - sign.z))) }))
      .sort((a, b) => a.offset - b.offset)[0];
    assert.ok(road);
    const nearest = road.candidate.samples.reduce((best, sample) => Math.hypot(sample.x - sign.x, sample.z - sign.z) < Math.hypot(best.x - sign.x, best.z - sign.z) ? sample : best);
    const outX = sign.x - nearest.x, outZ = sign.z - nearest.z;
    assert.ok(Math.abs(Math.hypot(outX, outZ) - road.candidate.halfWidth - CURB_SIGNS.fromCurb) < 0.6);
    const faceX = Math.sin(sign.yaw), faceZ = Math.cos(sign.yaw);
    const travelX = -faceX, travelZ = -faceZ;
    assert.ok(outX * -travelZ + outZ * travelX > 0);
    assert.ok(Math.abs(faceX * nearest.tx + faceZ * nearest.tz) > Math.cos(CURB_SIGNS.yawJitter) - 1e-6);
  }
});

test('variant weights cover the unit roll and chunks keep every sign', () => {
  assert.equal(pickVariant(0), 0);
  assert.equal(pickVariant(0.999), CURB_SIGNS.variants - 1);
  assert.equal(chunkSigns(signs).flat().length, signs.length);
  assert.ok(existsSync(`public/${CURB_SIGNS.url}`));
  assert.ok(existsSync(`public/${CURB_SIGNS.shadowUrl}`));
});
