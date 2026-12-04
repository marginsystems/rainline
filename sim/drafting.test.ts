import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureDraft } from './drafting.ts';

test('tucking closely behind a same-way car at speed builds strong slipstream', () => {
  const ahead = [{ distance: 112, lateral: -1.85, direction: 1 as const }];
  assert.equal(measureDraft(ahead, 100, -1.85, 12), 0);
  const strength = measureDraft(ahead, 100, -1.85, 38);
  assert.ok(strength > 0.85, `expected strong draft, got ${strength}`);
  assert.equal(measureDraft(ahead, 100, -5.55, 38), 0);
});

test('oncoming or flying vehicles never provide a slipstream', () => {
  assert.equal(measureDraft([{ distance: 112, lateral: 1.85, direction: -1 }], 100, 1.85, 40), 0);
  assert.equal(measureDraft([{ distance: 112, lateral: -1.85, direction: 1, flying: true }], 100, -1.85, 40), 0);
});
