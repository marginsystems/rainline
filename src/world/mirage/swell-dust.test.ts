import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SWELL, SWELL_WAVE } from '../../../sim/mirage/swell.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planSwellDust, risesAt, SWELL_TAKES } from './swell-dust.ts';

test('dust rises with the slabs it comes from and is gone soon after the last one', () => {
  const { puffs } = planSwellDust(buildTrack(MIRAGE_COAST));
  assert.ok(puffs.length > 100 && puffs.length < 260);
  for (const { born, life, density } of puffs) assert.ok(born >= risesAt(SWELL.from) && born < SWELL_TAKES && life < 4 && density > 0.05 && density < 1);
  assert.equal(risesAt(SWELL_WAVE.from), 0);
});
