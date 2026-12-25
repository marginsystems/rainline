import { block, lettering, MARK_KIND, wordWidth, type Flat, type MarkFrame, type Paint } from './mark-shapes.ts';
import type { Solid, Triple } from './solid.ts';
import { standAt } from './tower.ts';

export const SIGN_COLOURS = {
  cream: [0.34, 0.27, 0.17],
  white: [0.3, 0.29, 0.26],
  red: [0.5, 0.07, 0.035],
  amber: [0.46, 0.2, 0.04],
} as const satisfies Readonly<Record<string, Triple>>;

export interface RoofSign {
  readonly word: string;
  readonly colour: keyof typeof SIGN_COLOURS;
  readonly right: Flat;
  readonly left: Flat;
  readonly roof: number;
  readonly tall: number;
}

export const ROOF_SIGNS: readonly RoofSign[] = [
  { word: 'TEATRO', colour: 'cream', right: [487.42, 102.63], left: [479.29, 83.08], roof: 17.17, tall: 3 },
  { word: 'SARTORIA', colour: 'white', right: [492.29, 170.37], left: [493.81, 145.31], roof: 26.11, tall: 3.1 },
  { word: 'VERMUT', colour: 'red', right: [519.13, 248.71], left: [528.49, 220], roof: 37.8, tall: 5 },
  { word: 'ESPRESSO', colour: 'amber', right: [446.25, 284.45], left: [458.59, 267.4], roof: 26.11, tall: 2.7 },
  { word: 'AMARO', colour: 'red', right: [431.73, 351.01], left: [456.36, 332.85], roof: 70.6, tall: 6 },
  { word: 'OROLOGI', colour: 'cream', right: [382.06, 329.32], left: [403.37, 319.61], roof: 19.91, tall: 3.2 },
  { word: 'LIDO', colour: 'amber', right: [350.35, 376.65], left: [372.45, 372.98], roof: 51.6, tall: 5.4 },
  { word: 'NAVIGAZIONE', colour: 'white', right: [319.36, 338.35], left: [343.93, 338.04], roof: 15.61, tall: 2.5 },
  { word: 'RADIO', colour: 'red', right: [266.35, 372.63], left: [288.63, 374.97], roof: 51.6, tall: 5 },
];

export const SCAFFOLD = { gap: 0.2, clear: 1.5, inset: 0.7, deep: 0.3, post: 0.16, every: 3.2, brace: 2.2, rail: 0.13, iron: [0.05, 0.052, 0.055], side: 0.14 } as const;

export function signFrame(solid: Solid, { right, left }: Pick<RoofSign, 'right' | 'left'>): MarkFrame & { readonly wide: number } {
  const yaw = Math.atan2(left[1] - right[1], right[0] - left[0]);
  return { solid, stand: standAt((right[0] + left[0]) / 2, (right[1] + left[1]) / 2, yaw), key: [Math.sin(yaw), Math.cos(yaw)], wide: Math.hypot(right[0] - left[0], right[1] - left[1]) };
}

export function raiseRoofSigns(solid: Solid, signs: readonly RoofSign[] = ROOF_SIGNS): void {
  const { gap, clear, inset, deep, post, every, brace, rail, iron, side } = SCAFFOLD, steel: Paint = { kind: MARK_KIND.iron, colour: iron };
  for (const sign of signs) {
    const frame = signFrame(solid, sign), low = sign.roof + clear, top = low + sign.tall, long = wordWidth(sign.word, gap) * sign.tall, posts = Math.max(2, Math.round(long / every)), back = -inset - deep / 2, paint: Paint = { kind: MARK_KIND.sign, colour: SIGN_COLOURS[sign.colour], flood: 1 };
    lettering(frame, sign.word, { middle: 0, low, tall: sign.tall, gap, out: -inset, deep }, paint, { ...paint, flood: side });
    for (const y of [low + sign.tall * 0.14, top - sign.tall * 0.14]) block(frame, [0, y, back], [long, rail, rail], steel);
    for (let i = 0; i <= posts; i++) {
      const across = (i / posts - 0.5) * (long - post);
      block(frame, [across, (sign.roof + top) / 2, back - post], [post, top - sign.roof, post], steel);
      block(frame, [across, sign.roof + clear * 0.6, back - brace], [post, clear * 1.2, post], steel);
      block(frame, [across, low + rail, back - brace / 2], [rail, rail, brace], steel);
    }
  }
}
