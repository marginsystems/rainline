export interface FacadeStyle {
  readonly bay: number;
  readonly storey: number;
  readonly jamb: number;
  readonly sill: number;
  readonly head: number;
  readonly recess: number;
  readonly share: number;
  readonly panes: number;
  readonly transom: number;
  readonly office: boolean;
  readonly brick: number;
  readonly frame: readonly [number, number, number];
  readonly spandrel: number;
}

export interface LampLevels {
  readonly from: number;
  readonly span: number;
  readonly curve: number;
}

export const STYLE_NAMES = ['stone', 'curtain', 'deco', 'homes', 'grid', 'ribbon', 'party', 'brick'] as const;
export type StyleName = (typeof STYLE_NAMES)[number];

const PALE = [0.42, 0.4, 0.36] as const, DARK = [0.035, 0.036, 0.038] as const, BRONZE = [0.09, 0.065, 0.045] as const, GREEN = [0.05, 0.075, 0.06] as const;

export const STYLES: Readonly<Record<StyleName, FacadeStyle>> = {
  stone: { bay: 3, storey: 3.5, jamb: 0.29, sill: 0.2, head: 0.83, recess: 0.3, share: 0.46, panes: 2, transom: 0.74, office: false, brick: 0, frame: PALE, spandrel: 0 },
  curtain: { bay: 1.5, storey: 3.9, jamb: 0.02, sill: 0.25, head: 0.985, recess: 0.07, share: 0.42, panes: 1, transom: 0, office: true, brick: 0, frame: DARK, spandrel: 1 },
  deco: { bay: 2.4, storey: 3.7, jamb: 0.24, sill: 0.27, head: 0.92, recess: 0.36, share: 0.4, panes: 2, transom: 0.6, office: true, brick: 0, frame: BRONZE, spandrel: 0.55 },
  homes: { bay: 3.4, storey: 3.1, jamb: 0.13, sill: 0.05, head: 0.8, recess: 0.22, share: 0.46, panes: 2, transom: 0, office: false, brick: 0, frame: PALE, spandrel: 0 },
  grid: { bay: 3.6, storey: 3.7, jamb: 0.12, sill: 0.17, head: 0.88, recess: 0.66, share: 0.4, panes: 3, transom: 0, office: true, brick: 0, frame: DARK, spandrel: 0 },
  ribbon: { bay: 1.8, storey: 3.6, jamb: 0.012, sill: 0.32, head: 0.86, recess: 0.16, share: 0.42, panes: 1, transom: 0, office: true, brick: 0, frame: DARK, spandrel: 0 },
  party: { bay: 4.8, storey: 3.5, jamb: 0.42, sill: 0.34, head: 0.68, recess: 0.18, share: 0.28, panes: 1, transom: 0, office: false, brick: 0.35, frame: PALE, spandrel: 0 },
  brick: { bay: 2.8, storey: 3.4, jamb: 0.26, sill: 0.22, head: 0.82, recess: 0.24, share: 0.46, panes: 2, transom: 0.68, office: false, brick: 1, frame: GREEN, spandrel: 0 },
};

export const PANE = { clear: 0.86, spandrel: 0.8, steps: 256 } as const;

export const styleIndex = (name: StyleName): number => STYLE_NAMES.indexOf(name);
export const styleList = (read: (style: FacadeStyle) => number): number[] => STYLE_NAMES.map((name) => read(STYLES[name]));

const openShare = (style: FacadeStyle): number => (1 - style.jamb * 2) * (style.head - style.sill);

export function meanGlow(style: FacadeStyle, roomMean: number): number {
  return style.share * openShare(style) * roomMean;
}

export function glassShare(style: FacadeStyle): number {
  return openShare(style) * PANE.clear + style.spandrel * PANE.spandrel * (1 - style.jamb * 2) * (1 - style.head + style.sill);
}

export const lampLevel = ({ from, span, curve }: LampLevels, effort: number): number => 2 ** (from + span * effort ** curve);

export function meanLevel(levels: LampLevels): number {
  let sum = 0;
  for (let i = 0; i < PANE.steps; i++) sum += lampLevel(levels, (i + 0.5) / PANE.steps);
  return sum / PANE.steps;
}
