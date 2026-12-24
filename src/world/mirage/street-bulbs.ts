import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';
import { LAMPS } from './finish.ts';
import type { Triple } from './solid.ts';

export const STREET_BULBS = {
  from: 944, to: 1280,
  post: { lateral: 13.27, height: 6.75 },
  wall: { lateral: 20.85, height: 6.5 },
  every: 0.54,
  sag: 0.95,
  metres: 0.18,
  tone: [1, 0.52, 0.18],
  level: 0.95,
  wakes: 1,
} as const;

export function planBulbs(track: Track): Triple[] {
  const { from, to, post, wall, every, sag } = STREET_BULBS, half = LAMPS.streetSpacing / 2, frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 }, places: Triple[] = [], first = Math.ceil((from - LAMPS.streetFrom) / LAMPS.streetSpacing) * 2;
  const end = (step: number): Triple => {
    const { lateral, height } = step % 2 === 0 ? post : wall, { x, z, nx, nz } = frameAlong(track, LAMPS.streetFrom + step * half, frame);
    return [x + nx * lateral, height, z + nz * lateral];
  };
  for (let step = first; LAMPS.streetFrom + (step + 1) * half < to; step++) {
    const [ax, ay, az] = end(step), [bx, by, bz] = end(step + 1), count = Math.round(Math.hypot(bx - ax, by - ay, bz - az) / every);
    for (let k = 1; k < count; k++) {
      const share = k / count;
      places.push([ax + (bx - ax) * share, ay + (by - ay) * share - sag * 4 * share * (1 - share), az + (bz - az) * share]);
    }
  }
  return places;
}
