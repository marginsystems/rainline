import { clamp, lerp } from './math.ts';
import { sampleAt, type Track } from './track.ts';

export const KERB = { lip: 0.004, rise: 0.07, reach: 4 } as const;

export function surfaceHeight(track: Track, lateral: number): number {
  const edge = Math.abs(lateral) - track.halfWidth;
  if (edge <= 0) return 0;
  if (edge <= track.kerbWidth) return lerp(KERB.lip, KERB.rise, edge / track.kerbWidth);
  const width = track.wallOffset - track.halfWidth - track.kerbWidth;
  return KERB.rise * (1 - clamp((edge - track.kerbWidth) / width, 0, 1));
}

export function wheelSurface(track: Track, index: number, x: number, z: number): number {
  let nearest = sampleAt(track, index);
  let best = Infinity;
  for (let j = -KERB.reach; j <= KERB.reach; j++) {
    const s = sampleAt(track, index + j);
    const distance = (x - s.x) ** 2 + (z - s.z) ** 2;
    if (distance < best) { best = distance; nearest = s; }
  }
  return surfaceHeight(track, (x - nearest.x) * nearest.nx + (z - nearest.z) * nearest.nz);
}
