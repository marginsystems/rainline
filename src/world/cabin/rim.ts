import { smoothstep, wrapAngle } from '../../../sim/math.ts';

const DEGREE = Math.PI / 180;

export const RIM = {
  radius: 0.178,
  flat: 0.15,
  soften: 0.012,
  rest: 8 * DEGREE,
  span: 11 * DEGREE,
  loose: 0.37,
  soft: 8 * DEGREE,
  spokes: [[-29 * DEGREE, 0], [-126 * DEGREE, -48 * DEGREE], [160 * DEGREE, 202 * DEGREE]],
} as const;

export interface Grasp {
  x: number;
  y: number;
  lean: number;
  loose: number;
}

export function rimAt(angle: number): readonly [number, number] {
  const { radius, flat, soften } = RIM, down = -radius * Math.sin(angle);
  return [radius * Math.cos(angle), (Math.hypot(down - flat, soften) - down - flat) / 2];
}

function heading(angle: number): number {
  const [x0, y0] = rimAt(angle - RIM.span), [x1, y1] = rimAt(angle + RIM.span);
  return Math.atan2(y1 - y0, x1 - x0);
}

export function loosened(angle: number): number {
  const { soft, loose, spokes } = RIM;
  return loose * spokes.reduce((most, [from, to]) => {
    const half = (to - from) / 2, off = Math.abs(wrapAngle(angle - from - half));
    return Math.max(most, 1 - smoothstep(half, half + soft, off));
  }, 0);
}

export function grasp(side: 1 | -1, past: number, to: Grasp): Grasp {
  const moved = side * past, angle = RIM.rest + moved, lean = wrapAngle(heading(angle) - heading(RIM.rest) - moved), turned = moved + lean;
  const [x, y] = rimAt(angle), [restX, restY] = rimAt(RIM.rest), cos = Math.cos(turned), sin = Math.sin(turned);
  to.x = side * (x - restX * cos + restY * sin);
  to.y = y - restX * sin - restY * cos;
  to.lean = side * lean;
  to.loose = loosened(angle);
  return to;
}
