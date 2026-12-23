import assert from 'node:assert/strict';
import { test } from 'node:test';
import { letGo, LOOSE } from '../../sim/mirage/rival-loose.ts';
import { finishesOf, wheelPace } from './rival-view.ts';

test('wheels roll with the road, stand still when they lock, and spin when a rival pulls away', () => {
  assert.equal(wheelPace(40, false, null), 40);
  const locked = { ...letGo(1.5, true), rear: 0.9, front: 0.5 };
  assert.ok(Math.abs(wheelPace(40, false, locked) - 4) < 1e-9 && wheelPace(40, true, locked) === 20);
  const leaving = { ...locked, phase: 'gather' as const, front: 0 };
  assert.ok(Math.abs(wheelPace(2, false, leaving) - 2 - LOOSE.wheelspin * 0.9) < 1e-9 && wheelPace(2, true, leaving) === 2);
});

test('exhaust tips are steel on every rival, unless its file has a finish of its own', () => {
  const own = { colour: 0x111111, metalness: 0, roughness: 1 };
  assert.ok((finishesOf({})['TipMetal']?.metalness ?? 0) > 0.9);
  assert.deepEqual(finishesOf({ finishes: { TipMetal: own, Rim: own } }), { TipMetal: own, Rim: own });
});
