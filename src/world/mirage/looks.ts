import { tilePhase, WAVES, type WorldMoment } from '../../../sim/mirage/world.ts';
import { blendLooks, type GradeLook } from '../../render/world-grade.ts';

export const LOOKS = {
  riviera: { shadows: [0.92, 0.995, 1.08], lights: [1, 0.995, 0.97], contrast: 1.12, saturation: 1, vibrance: 0.38, bright: [1.5, 0, 0.05], pale: 0.4, yellow: 0.95, leaves: 1 },
  amber: { shadows: [1, 0.98, 1.05], lights: [1.03, 0.985, 0.95], contrast: 1.1, saturation: 1.05, vibrance: 0.2, bright: [1.28, 0, 0.08], pale: 0, yellow: 0.4, leaves: 0 },
  gallery: { shadows: [0.9, 1.02, 1.05], lights: [1.02, 1.01, 0.97], contrast: 1.18, saturation: 1.18, vibrance: 0.4, bright: [1.28, 0, 0.08], pale: 0, yellow: 0.3, leaves: 0 },
  sunset: { shadows: [0.92, 0.99, 1.1], lights: [1.02, 0.99, 0.96], contrast: 1.16, saturation: 1, vibrance: 0.34, bright: [1.5, 0, 0.05], pale: 0.2, yellow: 0.9, leaves: 1 },
  downtown: { shadows: [0.87, 0.955, 1.17], lights: [0.92, 1, 1.1], contrast: 1.27, saturation: 1.04, vibrance: 0.37, bright: [1.58, 0.02, 0.2], pale: 0, yellow: 0.96, leaves: 0 },
} as const satisfies Record<string, GradeLook>;

export function lookAt(moment: WorldMoment): GradeLook {
  const open = blendLooks(blendLooks(LOOKS.riviera, LOOKS.sunset, moment.dusk), LOOKS.downtown, moment.night);
  if (moment.shelter <= 0) return open;
  const turned = tilePhase(WAVES.tunnel, moment.station, moment.station);
  return blendLooks(open, blendLooks(LOOKS.amber, LOOKS.gallery, turned), moment.shelter);
}
