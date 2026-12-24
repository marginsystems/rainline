import type { QualityTier } from './render/quality.ts';
import { clearSkyBlend } from './render/quality/clear-sky-blend.ts';
import { shadowMapSize } from './render/quality/shadow-map-size.ts';
import { shutter } from './render/quality/shutter.ts';
import { tarSeal } from './render/quality/tar-seal.ts';
import { vehicleReflectionInterval } from './render/quality/vehicle-reflection-interval.ts';
import type { Stage } from './render/stage.ts';
import type { ActiveVenue } from './venue-session.ts';

export function applyQualityTier(stage: Stage, active: ActiveVenue, tier: QualityTier): void {
  stage.applyTier(tier);
  active.sky.setShadowMapSize(shadowMapSize(tier));
  active.sky.setClearSkyBlend?.(clearSkyBlend(tier));
  active.vehicleProbe?.setInterval(vehicleReflectionInterval(tier));
  active.venue.road.tarSeal.value = Number(tarSeal(tier));
  active.venue.road.streaks.value = Number(shutter(tier));
}
