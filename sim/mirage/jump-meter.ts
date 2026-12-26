export const JUMP_METER = { worthMetres: 6, refillsFrom: 45 } as const;

export const fillsBoost = (metres: number | null): boolean => metres !== null && metres >= JUMP_METER.refillsFrom;

export type JumpMeter = (flying: boolean, rescued: boolean, distance: number) => number | null;

export function createJumpMeter(): JumpMeter {
  let from: number | null = null;
  return (flying, rescued, distance) => {
    if (rescued) {
      from = null;
      return null;
    }
    if (flying) {
      from ??= distance;
      return null;
    }
    const metres = from === null ? 0 : distance - from;
    from = null;
    return metres >= JUMP_METER.worthMetres ? Math.round(metres) : null;
  };
}
