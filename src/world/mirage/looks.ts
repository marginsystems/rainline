import { tilePhase, WAVES, type WorldMoment } from '../../../sim/mirage/world.ts';
import { blendLooks, type GradeLook } from '../../render/world-grade.ts';

export const LOOKS = {
  riviera: { shadows: [0.94, 1, 1.07], lights: [1.03, 1, 0.96], contrast: 1.36, saturation: 0.96, vibrance: 0.2 },
  amber: { shadows: [1.02, 0.98, 1.02], lights: [1.05, 0.98, 0.92], contrast: 1.02, saturation: 1.08, vibrance: 0.2 },
  gallery: { shadows: [0.9, 1.02, 1.05], lights: [1.02, 1.01, 0.97], contrast: 1.14, saturation: 1.24, vibrance: 0.4 },
  sunset: { shadows: [0.92, 1.02, 0.98], lights: [1.05, 0.99, 0.94], contrast: 1.18, saturation: 1.14, vibrance: 0.34 },
  downtown: { shadows: [0.88, 0.98, 1.14], lights: [1.09, 0.945, 0.9], contrast: 1.1, saturation: 1.2, vibrance: 0.42 },
} as const satisfies Record<string, GradeLook>;

export function lookAt(moment: WorldMoment): GradeLook {
  const open = blendLooks(blendLooks(LOOKS.riviera, LOOKS.sunset, moment.dusk), LOOKS.downtown, moment.night);
  if (moment.shelter <= 0) return open;
  const turned = tilePhase(WAVES.tunnel, moment.station, moment.station);
  return blendLooks(open, blendLooks(LOOKS.amber, LOOKS.gallery, turned), moment.shelter);
}
