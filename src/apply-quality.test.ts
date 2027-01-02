import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyQualityTier } from './apply-quality.ts';
import { tierAt } from './render/quality.ts';
import type { Stage } from './render/stage.ts';
import type { ActiveVenue } from './venue-session.ts';

test('applyQualityTier unbinds car reflection probe before releasing probe VRAM on tiers 3 and 4', () => {
  const events: string[] = [];
  const stage = { applyTier: () => { events.push('stage'); } } as unknown as Stage;
  const active = {
    sky: { setShadowMapSize: () => {}, setClearSkyBlend: () => {} },
    carVisual: { setReflectionProbe: (texture: unknown) => { events.push(`probe:${String(texture)}`); } },
    vehicleProbe: { setInterval: (seconds: number) => { events.push(`interval:${seconds}`); } },
    venue: { road: { tarSeal: { value: 0 }, streaks: { value: 0 } } },
  } as unknown as ActiveVenue;

  applyQualityTier(stage, active, tierAt(2));
  assert.ok(!events.includes('probe:null'));

  events.length = 0;
  applyQualityTier(stage, active, tierAt(3));
  assert.deepEqual(events, ['stage', 'probe:null', 'interval:0']);

  events.length = 0;
  applyQualityTier(stage, active, tierAt(4));
  assert.deepEqual(events, ['stage', 'probe:null', 'interval:0']);
});
