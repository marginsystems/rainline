import { railOffset } from '../../sim/relief.ts';
import { locate, type Track } from '../../sim/track.ts';

export const DEBRIS_FLOOR = { pastRail: 0.4, raised: 1 } as const;

export type FloorAt = (x: number, z: number) => number;

export function debrisFloor(track: Track, index: number): FloorAt {
  const { relief } = track;
  if (!relief) return () => 0;
  let near = index;
  return (x, z) => {
    const at = locate(track, x, z, near), middle = relief.height(at.progress, 0, 0);
    near = at.index;
    const overEdge = Math.abs(at.lateral) > railOffset(track, relief, at.progress) + DEBRIS_FLOOR.pastRail;
    if (overEdge && middle - relief.base(at.progress) > DEBRIS_FLOOR.raised) return Number.NEGATIVE_INFINITY;
    return relief.height(at.progress, at.lateral, 0);
  };
}
