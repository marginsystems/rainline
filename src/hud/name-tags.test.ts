import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NAME_TAGS, reachFor, scaleFor } from './name-tags.ts';

test('name tags are fully shown up close and fade out with distance', () => {
  assert.equal(reachFor(10), 1);
  assert.equal(reachFor(NAME_TAGS.fullUntil), 1);
  const middle = reachFor((NAME_TAGS.fullUntil + NAME_TAGS.goneAt) / 2);
  assert.ok(middle > 0.4 && middle < 0.6, `middle ${middle}`);
  assert.equal(reachFor(NAME_TAGS.goneAt), 0);
  assert.equal(reachFor(NAME_TAGS.goneAt * 3), 0);
  assert.equal(scaleFor(10), 1);
  assert.equal(scaleFor(NAME_TAGS.goneAt), NAME_TAGS.farScale);
  const midScale = scaleFor((NAME_TAGS.fullUntil + NAME_TAGS.goneAt) / 2);
  assert.ok(midScale > NAME_TAGS.farScale && midScale < 1, `midScale ${midScale}`);
});
