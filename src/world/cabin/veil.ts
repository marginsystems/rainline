import { smoothstep } from '../../../sim/math.ts';
import { CABIN } from '../../camera/cabin-view.ts';

export const VEIL = { flat: 0.09, outside: 0.42, inside: 0.4, most: 1 } as const;

export function veilShade(eyeDistance: number, boarding: boolean): number {
  if (!boarding) return 0;
  const away = eyeDistance - CABIN.bodyHiddenWithin, { flat, outside, inside, most } = VEIL;
  return most * (1 - (away > 0 ? smoothstep(flat, flat + outside, away) : smoothstep(flat, flat + inside, -away)));
}
