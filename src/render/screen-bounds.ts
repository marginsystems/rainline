import * as THREE from 'three';

export const SCREEN_BOUNDS = { leastW: 0.05, margin: 0.004 } as const;

export type Corner = readonly [number, number, number];

const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
const corners = Array.from({ length: 8 }, () => new THREE.Vector4()), cut = new THREE.Vector4();

export function screenBounds(clipFromBox: THREE.Matrix4, low: Corner, high: Corner, into: THREE.Vector4): boolean {
  const { leastW, margin } = SCREEN_BOUNDS;
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  const include = ({ x, y, w }: THREE.Vector4): void => {
    const u = x / w * 0.5 + 0.5, v = y / w * 0.5 + 0.5;
    left = Math.min(left, u);
    right = Math.max(right, u);
    bottom = Math.min(bottom, v);
    top = Math.max(top, v);
  };
  corners.forEach((corner, i) => {
    corner.set(i & 1 ? high[0] : low[0], i & 2 ? high[1] : low[1], i & 4 ? high[2] : low[2], 1).applyMatrix4(clipFromBox);
    if (corner.w >= leastW) include(corner);
  });
  for (const [a, b] of EDGES) {
    const from = corners[a], to = corners[b];
    if (from && to && from.w >= leastW !== to.w >= leastW) include(cut.lerpVectors(from, to, (leastW - from.w) / (to.w - from.w)));
  }
  into.set(left - margin, bottom - margin, right + margin, top + margin);
  return into.x < 1 && into.y < 1 && into.z > 0 && into.w > 0;
}
