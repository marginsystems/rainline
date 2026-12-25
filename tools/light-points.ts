import type * as THREE from 'three';

export const LIGHT_POINTS = { cell: 0.02, apart: 0.002, alike: 0.94, reach: 7 } as const;

export interface LightPoints {
  readonly of: readonly number[];
  readonly first: readonly number[];
}

function cellsNear(metres: number): readonly number[] {
  const { cell, apart } = LIGHT_POINTS, own = Math.floor(metres / cell), before = Math.floor((metres - apart) / cell), after = Math.floor((metres + apart) / cell);
  return before < own ? [own, before] : after > own ? [own, after] : [own];
}

export function lightPoints(geometry: THREE.BufferGeometry): LightPoints {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), of: number[] = [], first: number[] = [], there = new Map<string, number[]>();
  if (geometry.getIndex()) {
    const each = Array.from({ length: position.count }, (_, i) => i);
    return { of: each, first: each };
  }
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i), across = cellsNear(x), up = cellsNear(y), along = cellsNear(z), own = `${across[0]},${up[0]},${along[0]}`;
    let twin = Infinity;
    for (const a of across) for (const b of up) for (const c of along) for (const point of there.get(`${a},${b},${c}`) ?? []) {
      const at = first[point] ?? i, alike = normal.getX(at) * normal.getX(i) + normal.getY(at) * normal.getY(i) + normal.getZ(at) * normal.getZ(i);
      if (point < twin && alike > LIGHT_POINTS.alike && Math.hypot(position.getX(at) - x, position.getY(at) - y, position.getZ(at) - z) <= LIGHT_POINTS.apart) twin = point;
    }
    if (twin === Infinity) {
      twin = first.length;
      first.push(i);
      there.set(own, [...there.get(own) ?? [], twin]);
    }
    of.push(twin);
  }
  return { of, first };
}
