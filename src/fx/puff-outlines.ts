const SIDES = 8;
const TURN = (Math.PI * 2) / SIDES;

export const PUFF_OUTLINES = {
  shown: 0.03,
  edges: [
    [0.87, 0.89, 0.83, 0.89, 0.71, 0.9, 0.83, 0.85],
    [0.83, 0.51, 0.6, 0.85, 0.91, 0.9, 0.83, 0.94],
    [0.93, 0.89, 0.9, 0.76, 0.85, 0.85, 0.74, 0.89],
    [0.83, 0.76, 0.87, 0.77, 0.77, 0.89, 0.6, 0.72],
    [0.83, 0.89, 0.84, 0.85, 0.65, 0.85, 0.9, 0.94],
    [0.58, 0.5, 0.78, 0.86, 0.77, 0.86, 0.9, 0.89],
    [0.9, 0.91, 0.71, 0.68, 0.74, 0.71, 0.9, 0.81],
    [0.87, 0.58, 0.46, 0.81, 0.9, 0.63, 0.73, 0.92],
    [0.78, 0.94, 0.85, 0.85, 0.85, 0.8, 0.71, 0.85],
    [0.8, 0.83, 0.71, 0.83, 0.9, 0.76, 0.9, 0.8],
    [0.61, 0.86, 0.83, 0.89, 0.9, 0.81, 0.9, 0.8],
    [0.84, 0.86, 0.58, 0.62, 0.84, 0.77, 0.52, 0.77],
    [0.9, 0.68, 0.79, 0.74, 0.9, 0.77, 0.64, 0.79],
    [0.64, 0.86, 0.87, 0.86, 0.9, 0.82, 0.8, 0.63],
    [0.9, 0.74, 0.77, 0.9, 0.87, 0.85, 0.71, 0.86],
    [0.85, 0.62, 0.74, 0.76, 0.74, 0.37, 0.39, 0.72],
  ],
} as const;

export const FULL_OUTLINE: readonly number[] = Array.from({ length: SIDES }, () => 1);

export function outlineCorners(edges: readonly number[]): [number, number][] {
  return edges.map((near, side) => {
    const next = edges[(side + 1) % edges.length] ?? near, from = side * TURN, to = from + TURN;
    return [(near * Math.sin(to) - next * Math.sin(from)) / Math.sin(TURN), (next * Math.cos(from) - near * Math.cos(to)) / Math.sin(TURN)];
  });
}
