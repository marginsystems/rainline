import { tilePhase, WAVES, type WorldMoment } from '../../../sim/mirage/world.ts';
import { blendLooks, type GradeLook } from '../../render/world-grade.ts';

export const LOOKS = {
  riviera: { shadows: [0.95, 1, 1.06], lights: [1.12, 0.95, 0.9], contrast: 1.24, saturation: 1.05, vibrance: 0.44, bright: [1.32, 0, 0.05], pale: 0.75 },
  amber: { shadows: [1.02, 0.98, 1.02], lights: [1.05, 0.98, 0.92], contrast: 1.02, saturation: 1.08, vibrance: 0.2, bright: [1.22, 0, 0.08], pale: 0 },
  gallery: { shadows: [0.9, 1.02, 1.05], lights: [1.02, 1.01, 0.97], contrast: 1.14, saturation: 1.24, vibrance: 0.4, bright: [1.22, 0, 0.08], pale: 0 },
  sunset: { shadows: [0.98, 1.01, 0.96], lights: [1.09, 0.965, 0.91], contrast: 1.12, saturation: 1.05, vibrance: 0.3, bright: [1.38, 0, 0.05], pale: 0.45 },
  downtown: { shadows: [0.9, 0.98, 1.12], lights: [0.98, 0.995, 1.045], contrast: 1.08, saturation: 1.12, vibrance: 0.36, bright: [1.4, 0.02, 0.2], pale: 0 },
} as const satisfies Record<string, GradeLook>;

export function lookAt(moment: WorldMoment): GradeLook {
  const open = blendLooks(blendLooks(LOOKS.riviera, LOOKS.sunset, moment.dusk), LOOKS.downtown, moment.night);
  if (moment.shelter <= 0) return open;
  const turned = tilePhase(WAVES.tunnel, moment.station, moment.station);
  return blendLooks(open, blendLooks(LOOKS.amber, LOOKS.gallery, turned), moment.shelter);
}
