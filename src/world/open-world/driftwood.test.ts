import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt, shoreAt } from '../../../sim/world/world.ts';
import { sandSurfaceHeight } from './kelp-wrack.ts';
import { DRIFTWOOD, planDriftwood, shadowStripGeometry } from './driftwood.ts';

const world = buildWorld(MALIBU);
const pieces = planDriftwood(world);

test('driftwood lies mostly along the wrack line, clear of roads and houses', () => {
  assert.ok(pieces.length > 40);
  const wrack = pieces.filter((piece) => shoreAt(world.map, piece.x) - piece.z <= DRIFTWOOD.fromShore[1] + DRIFTWOOD.clusterReach);
  assert.ok(wrack.length > pieces.length * 0.6);
  for (const piece of pieces) {
    assert.ok(piece.z < shoreAt(world.map, piece.x) - DRIFTWOOD.fromShore[0] / 2);
    assert.ok(piece.z > sandStartAt(world, piece.x) + DRIFTWOOD.verge);
    assert.equal(onAnyRoad(world.index, piece.x, piece.z, DRIFTWOOD.roadMargin), null);
    assert.ok(piece.y < sandSurfaceHeight(world, piece.x, piece.z));
  }
});

test('every variant washes up and pieces never sit inside one another', () => {
  for (let variant = 0; variant < DRIFTWOOD.variants; variant++) assert.ok(pieces.some((piece) => piece.variant === variant));
  pieces.forEach((piece, index) => {
    for (const other of pieces.slice(index + 1)) {
      const apart = Math.hypot(other.x - piece.x, other.z - piece.z);
      assert.ok(apart >= (DRIFTWOOD.reach[other.variant] ?? 1) * other.scale + (DRIFTWOOD.reach[piece.variant] ?? 1) * piece.scale);
    }
  });
});

test('each variant reads its own strip of the shadow atlas', () => {
  for (let variant = 0; variant < DRIFTWOOD.variants; variant++) {
    const uv = shadowStripGeometry(variant).getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      assert.ok(uv.getY(i) >= variant / DRIFTWOOD.variants - 1e-6 && uv.getY(i) <= (variant + 1) / DRIFTWOOD.variants + 1e-6);
    }
  }
  assert.ok(existsSync(`public/${DRIFTWOOD.url}`));
  assert.ok(existsSync(`public/${DRIFTWOOD.shadowUrl}`));
});
