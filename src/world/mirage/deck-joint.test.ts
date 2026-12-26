import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DECK_JOINT, DECK_NOISE, JOINT_GLOW, JOINT_STEEL, jointWear } from './deck-joint.ts';

test('two combs, their gap and their bolts fit into the steel of the joint', () => {
  const { wide, rim, comb, bolts } = DECK_JOINT, [near, far] = bolts.rows, open = comb.reach + comb.gap;
  assert.ok(wide > 0.25 && wide < 0.36);
  assert.ok(near - bolts.radius * bolts.ring > rim && far + bolts.radius * bolts.ring < wide - rim);
  assert.ok(near + bolts.radius * bolts.ring < comb.middle - open && far - bolts.radius * bolts.ring > comb.middle + open);
});

test('the wear of the last metre never makes the concrete smoother than a wet lane', () => {
  for (const text of [jointWear(null), jointWear({ along: 1284.9, until: 6.4 })]) {
    assert.ok(!/NaN|undefined|Infinity/.test(text + JOINT_STEEL + JOINT_GLOW + DECK_NOISE));
    assert.ok(text.trimEnd().endsWith('0.34, 1.0);'));
    for (const name of ['joinBack', 'joinOff', 'joinRun', 'joinSoft', 'joinLong', 'joinOn', 'deckWorn', 'deckRubber']) assert.ok(text.includes(`${name} =`), name);
  }
  assert.ok(jointWear({ along: 1284.9, until: 6.4 }).includes('1284.9'));
});
