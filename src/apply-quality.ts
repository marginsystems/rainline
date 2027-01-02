import type { QualityTier } from './render/quality.ts';
import { clearSkyBlend } from './render/quality/clear-sky-blend.ts';
import { auroraSteps, curtainSteps } from './render/quality/aurora-steps.ts';
import { rocketFlameSteps } from './render/quality/rocket-flame-steps.ts';
import { shadowMapSize } from './render/quality/shadow-map-size.ts';
import { shutter } from './render/quality/shutter.ts';
import { starDensity, stellarDetail } from './render/quality/stellar-detail.ts';
import { tarSeal } from './render/quality/tar-seal.ts';
import { vehicleReflectionInterval } from './render/quality/vehicle-reflection-interval.ts';
import type { Stage } from './render/stage.ts';
import type { ActiveVenue } from './venue-session.ts';
import { flameSteps } from './world/voyage/flame-steps.ts';

export function applyQualityTier(stage: Stage, active: ActiveVenue, tier: QualityTier): void {
  stage.applyTier(tier);
  active.sky.setShadowMapSize(shadowMapSize(tier));
  active.sky.setClearSkyBlend?.(clearSkyBlend(tier));
  const probeInterval = vehicleReflectionInterval(tier);
  if (probeInterval <= 0) active.carVisual.setReflectionProbe?.(null);
  active.vehicleProbe?.setInterval(probeInterval);
  active.venue.road.tarSeal.value = Number(tarSeal(tier));
  active.venue.road.streaks.value = Number(shutter(tier));
  starDensity.value = stellarDetail(tier);
  curtainSteps.value = auroraSteps(tier);
  flameSteps.value = rocketFlameSteps(tier);
}
