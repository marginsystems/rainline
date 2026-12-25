import type * as THREE from 'three';

export const PILLAR_FOOT = {
  middle: 0.34,
  low: [-0.578, -0.223, -1.16],
  way: [0.239, 0.464, 0.852],
  below: 0.07,
  within: 0.032,
  longer: 0.3,
} as const;

export function lengthenPillars(places: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): number {
  const { middle, low, way, below, within, longer } = PILLAR_FOOT;
  let moved = 0;
  for (let i = 0; i < places.count; i++) {
    const x = places.getX(i), side = x < middle ? 1 : -1, inward = side > 0 ? x : 2 * middle - x;
    const [across, up, back] = [inward - low[0], places.getY(i) - low[1], places.getZ(i) - low[2]], along = across * way[0] + up * way[1] + back * way[2];
    if (along > -below || Math.hypot(across - along * way[0], up - along * way[1], back - along * way[2]) > within) continue;
    places.setXYZ(i, x - side * way[0] * longer, places.getY(i) - way[1] * longer, places.getZ(i) - way[2] * longer);
    moved++;
  }
  places.needsUpdate = true;
  return moved;
}
