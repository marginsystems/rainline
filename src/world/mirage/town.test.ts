import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HARBOUR_SITE } from './ground-plan.ts';
import { quarterOf, TOWN } from './town.ts';

test('a house is drawn close up or from afar, with no gap between the two', () => {
  const [near, far] = TOWN.levels;
  assert.equal(near.from, 0);
  assert.equal(near.until, far.from);
  assert.equal(far.until, 0);
});

test('the houses along the harbour street wear their own colours, those on the terraces behind and on the hill theirs', () => {
  const [from, to] = HARBOUR_SITE.lateral, back = 20;
  assert.equal(quarterOf({ lateral: 19, back }), 'street');
  assert.equal(quarterOf({ lateral: 40, back }), 'quay');
  assert.equal(quarterOf({ lateral: to + 60, back }), 'hill');
  assert.equal(quarterOf({ lateral: 40, back: HARBOUR_SITE.back[1] + 60 }), 'hill');
  assert.ok(TOWN.street > from && TOWN.street < 26);
});
