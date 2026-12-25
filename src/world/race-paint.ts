import type * as THREE from 'three';
import { BARE, metallic, SPILL, type Dressing } from './car-coat.ts';
import { glsl, SEAM_FIND, seamed, stradaPaint } from './car-seams.ts';
import type { Suit } from './car-suit.ts';
import type { WardrobeLook } from './car-wardrobe.ts';
import { worn } from './car-wear.ts';
import { gathered } from './mirage/finish-kin.ts';

export const RACED = { strada: 0, rival: 1, part: 2 } as const;

export const stradaLacquer = (paint: Dressing, rain: THREE.IUniform<number>, { dusty, metal }: Pick<WardrobeLook, 'dusty' | 'metal'>): Dressing => worn(metallic(stradaPaint(paint), metal), rain, dusty.paint);

interface Half {
  readonly declare: string;
  readonly find: string;
  readonly surface: string;
  readonly settled: string;
}

function half(paint: Dressing, { key, declare, surface, settled = '' }: Dressing): Half {
  const base = seamed(paint), [find, rest, ...more] = surface.slice(base.surface.length).split(SEAM_FIND);
  if (!declare.startsWith(base.declare) || !surface.startsWith(base.surface) || find === undefined || rest === undefined || more.length > 0) throw new Error(`the paint ${key} does not look for its nearest cut the shared way`);
  return { declare: declare.slice(base.declare.length), find, surface: rest, settled };
}

export function racePaint(paint: Dressing, strada: Dressing, rival: Dressing, raced: boolean): Dressing {
  const base = seamed(paint), ours = half(paint, strada), theirs = half(paint, rival), either = (text: 'find' | 'surface'): string => `if (uRaced > ${glsl(RACED.rival - 0.5)}) {${theirs[text]}\n} else {${ours[text]}\n}`;
  return {
    ...paint,
    key: 'race-paint',
    declare: `${base.declare}\nuniform float uRaced;${ours.declare}${theirs.declare}`,
    surface: `${base.surface}\n${either('find')}\n${SEAM_FIND}\n${either('surface')}`,
    settled: `${ours.settled}${theirs.settled}`,
    uniforms: { ...strada.uniforms, ...rival.uniforms, ...(raced ? rival : strada).uniforms, uRaced: { value: raced ? RACED.rival : RACED.strada } },
  };
}

export interface Lacquered {
  readonly paint: Dressing;
  readonly parts: Suit;
}

export function lacquered(paint: Dressing, parts: Suit): Lacquered {
  const { uniforms: blank, settled = '', wears = [], ...small } = parts.cut(BARE), { settled: own = '' } = paint;
  if (!own.includes(settled)) throw new Error(`the paint ${paint.key} does not settle its lacquer the way the small parts do`);
  const text: Omit<Dressing, 'uniforms'> = {
    ...small,
    key: paint.key,
    declare: gathered([paint.declare, small.declare]),
    surface: `if (uRaced < ${glsl(RACED.part - 0.5)}) {${paint.surface}\n${SPILL}\n} else {\n${small.surface}\n}`,
    settled: own,
    wears: ['paint', ...wears],
  };
  return {
    paint: { ...text, uniforms: { ...blank, ...paint.uniforms } },
    parts: {
      looks: parts.looks,
      cut(dressing) {
        const cut = parts.cut(dressing);
        return cut === dressing ? dressing : { ...text, uniforms: { ...paint.uniforms, ...cut.uniforms, uRaced: { value: RACED.part } } };
      },
    },
  };
}
