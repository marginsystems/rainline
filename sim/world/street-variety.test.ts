import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from './malibu.ts';
import { buildRoad, indexRoads } from './roads.ts';
import { planFacades, resembles, roadsidePairs } from './street-variety.ts';
import { buildWorld, type Block } from './world.ts';

test('opposing copies are redesigned even when their footprint and tone match', () => {
  const road = buildRoad({ id: 'frontage', name: 'Frontage', kind: 'street', closed: false, halfWidth: 5, points: [[-140, 0], [140, 0]] });
  const a: Block = { kind: 'house', minX: -11, maxX: 11, minZ: -31, maxZ: -10, height: 8, tone: 0.22 };
  const b: Block = { ...a, minZ: 10, maxZ: 31 };
  const pairs = roadsidePairs([a, b], indexRoads([road]));
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]?.relation, 'opposite');
  const looks = planFacades([a, b], pairs);
  const left = looks.get(a), right = looks.get(b);
  assert.ok(left && right);
  assert.equal(resembles(a, left, b, right), false);
  assert.notEqual(left.form, right.form);
});

test('Malibu has visible-plan variety on opposite frontages and between coastal and office neighbors', () => {
  const world = buildWorld(MALIBU);
  const pairs = roadsidePairs(world.blocks, world.index);
  assert.ok(pairs.some((pair) => pair.relation === 'opposite'));
  assert.ok(pairs.some((pair) => pair.road === world.loop && pair.relation === 'adjacent'));
  assert.ok(pairs.some(({ relation, a, b }) => relation === 'adjacent' && [a, b].every(({ kind }) => kind === 'office' || kind === 'tower')));
  for (const { road, a, b } of pairs) {
    const left = world.facades.get(a), right = world.facades.get(b);
    assert.ok(left && right);
    assert.equal(resembles(a, left, b, right), false, `${road.name} frontage near ${a.minX}, ${a.minZ}`);
  }
});
