import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSfxVariator, SFX_PACE } from './sfx-variation.ts';
import { BOOST_STARTS, TURBO_BLOWOFFS } from './sounds.ts';

test('variator enforces anti-spam cooldowns per sound group', () => {
  const variator = createSfxVariator();
  const first = variator.pick('blowoff', TURBO_BLOWOFFS, 10, SFX_PACE.blowoffCooldown, 0.4, () => 0.2);
  assert.ok(first);
  assert.equal(variator.pick('blowoff', TURBO_BLOWOFFS, 10.5, SFX_PACE.blowoffCooldown, 0.4, () => 0.5), null);
  assert.equal(variator.pick('blowoff', TURBO_BLOWOFFS, 11.7, SFX_PACE.blowoffCooldown, 0.4, () => 0.5), null);
  const later = variator.pick('blowoff', TURBO_BLOWOFFS, 11.9, SFX_PACE.blowoffCooldown, 0.4, () => 0.2);
  assert.ok(later);
});

test('variator never repeats the same sound twice in a row and varies pitch subtly', () => {
  const variator = createSfxVariator();
  let last = '';
  for (let i = 0; i < 12; i++) {
    const shot = variator.pick('boost', BOOST_STARTS, i * 3, SFX_PACE.boostStartCooldown, 0.7, () => 0);
    assert.ok(shot);
    assert.notEqual(shot.sound, last);
    assert.ok(shot.rate >= SFX_PACE.pitchMin && shot.rate <= SFX_PACE.pitchMax);
    last = shot.sound;
  }
});
