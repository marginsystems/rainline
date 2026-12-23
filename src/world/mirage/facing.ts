export const FACING = { clear: 12, edge: Math.cos(1.3), turn: 0.14 } as const;

export interface Facing {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly detail: number;
}

export const apart = (at: Facing, x: number, z: number): number => Math.hypot(x - at.x, z - at.z) / at.detail;

export function unseen(at: Facing, x: number, z: number, room: number): boolean {
  const dx = x - at.x, dz = z - at.z, away = Math.hypot(dx, dz);
  return away > room + FACING.clear && dx * Math.sin(at.yaw) + dz * Math.cos(at.yaw) + room < away * FACING.edge;
}

export function createStepper(metres: number): (at: Facing) => boolean {
  let last: Facing | null = null;
  return (at) => {
    const turned = last ? Math.abs(Math.atan2(Math.sin(at.yaw - last.yaw), Math.cos(at.yaw - last.yaw))) : Infinity;
    if (last && last.detail === at.detail && turned < FACING.turn && (last.x - at.x) ** 2 + (last.z - at.z) ** 2 < metres ** 2) return false;
    last = { x: at.x, z: at.z, yaw: at.yaw, detail: at.detail };
    return true;
  };
}
