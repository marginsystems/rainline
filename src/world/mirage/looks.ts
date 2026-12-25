import { tilePhase, WAVES, type WorldMoment } from '../../../sim/mirage/world.ts';
import { blendLooks, type GradeLook } from '../../render/world-grade.ts';

export const LOOKS = {
  riviera: { shadows: [0.96, 0.995, 1.04], lights: [1.08, 0.985, 0.9], contrast: 1.3, saturation: 1.05, vibrance: 0.42, bright: [1.3, 0, 0.05], pale: 0.5, yellow: 0.8, leaves: 1 },
  amber: { shadows: [1, 0.98, 1.05], lights: [1.03, 0.985, 0.95], contrast: 1.1, saturation: 1.05, vibrance: 0.2, bright: [1.28, 0, 0.08], pale: 0, yellow: 0.4, leaves: 0 },
  gallery: { shadows: [0.9, 1.02, 1.05], lights: [1.02, 1.01, 0.97], contrast: 1.18, saturation: 1.18, vibrance: 0.4, bright: [1.28, 0, 0.08], pale: 0, yellow: 0.3, leaves: 0 },
  sunset: { shadows: [0.9, 1, 1.12], lights: [1.06, 0.98, 0.94], contrast: 1.3, saturation: 1.02, vibrance: 0.32, bright: [1.44, 0, 0.05], pale: 0.2, yellow: 0.65, leaves: 1 },
  downtown: { shadows: [0.89, 0.985, 1.13], lights: [0.955, 0.993, 1.11], contrast: 1.2, saturation: 1.08, vibrance: 0.4, bright: [1.5, 0.02, 0.2], pale: 0, yellow: 0.86, leaves: 0 },
} as const satisfies Record<string, GradeLook>;

export function lookAt(moment: WorldMoment): GradeLook {
  const open = blendLooks(blendLooks(LOOKS.riviera, LOOKS.sunset, moment.dusk), LOOKS.downtown, moment.night);
  if (moment.shelter <= 0) return open;
  const turned = tilePhase(WAVES.tunnel, moment.station, moment.station);
  return blendLooks(open, blendLooks(LOOKS.amber, LOOKS.gallery, turned), moment.shelter);
}
