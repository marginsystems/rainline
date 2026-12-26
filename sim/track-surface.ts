import { clamp, lerp, mod } from './math.ts';
import { sampleAt, type Track } from './track.ts';

export const KERB = { lip: 0.004, rise: 0.07, reach: 4 } as const;

export function surfaceHeight(track: Track, lateral: number): number {
  const edge = Math.abs(lateral) - track.halfWidth;
  if (edge <= 0) return 0;
  if (edge <= track.kerbWidth) return lerp(KERB.lip, KERB.rise, edge / track.kerbWidth);
  const width = track.wallOffset - track.halfWidth - track.kerbWidth;
  return KERB.rise * (1 - clamp((edge - track.kerbWidth) / width, 0, 1));
}

function nearestTo(track: Track, index: number, x: number, z: number): ReturnType<typeof sampleAt> {
  let nearest = sampleAt(track, index);
  let best = Infinity;
  for (let j = -KERB.reach; j <= KERB.reach; j++) {
    const s = sampleAt(track, index + j);
    const distance = (x - s.x) ** 2 + (z - s.z) ** 2;
    if (distance < best) { best = distance; nearest = s; }
  }
  return nearest;
}

export function surfaceBank(track: Track, index: number, x: number, z: number, yaw: number): number {
  const bank = track.relief?.bank;
  if (!bank) return 0;
  const { s, x: atX, z: atZ, tx, tz, nx, nz } = nearestTo(track, index, x, z), dx = x - atX, dz = z - atZ;
  return Math.atan(bank(mod(s + dx * tx + dz * tz, track.length), dx * nx + dz * nz)) * (Math.sin(yaw) * tx + Math.cos(yaw) * tz);
}

export function wheelSurface(track: Track, index: number, x: number, z: number): number {
  const nearest = nearestTo(track, index, x, z);
  const dx = x - nearest.x, dz = z - nearest.z;
  const lateral = dx * nearest.nx + dz * nearest.nz;
  const flat = surfaceHeight(track, lateral);
  if (!track.relief) return flat;
  return track.relief.height(mod(nearest.s + dx * nearest.tx + dz * nearest.tz, track.length), lateral, flat);
}
