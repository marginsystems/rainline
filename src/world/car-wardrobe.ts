import type * as THREE from 'three';
import { bayDressing, paneDressing, type BayUniforms } from './car-bay.ts';
import { BARE, type Dressing, type Metal } from './car-coat.ts';
import { CARBON, CLEAR, HOUSING, LENS, PLASTIC, roadLit, SLAT, UNDERTRAY } from './car-rear.ts';
import { carSuits, type Suit } from './car-suit.ts';
import { deeper, worn } from './car-wear.ts';
import { racePaint, stradaLacquer } from './race-paint.ts';
import { rivalPaint, styleOf } from './rival-finish.ts';
import { rotor, rubber } from './wheel-spin.ts';

export interface WardrobeLook {
  readonly carbon: { readonly wing: number; readonly undertray: number };
  readonly dusty: { readonly paint: number; readonly blacks: number };
  readonly metal: Metal;
}

export interface Wardrobe {
  dressing(material: string): Dressing;
  suit(material: THREE.MeshStandardMaterial): Suit | null;
}

export function stradaWardrobe(paint: Dressing, rain: THREE.IUniform<number>, bay: BayUniforms, look: WardrobeLook): Wardrobe {
  const { carbon, dusty } = look, suits = carSuits(paint, racePaint(paint, stradaLacquer(paint, rain, look), rivalPaint(paint, styleOf('strada')), false), worn(BARE, rain, dusty.blacks)), dressings: Readonly<Record<string, Dressing>> = {
    Bay: bayDressing(bay), BayGlass: paneDressing(bay), Paint: suits.paint, Accent: deeper(CARBON, carbon.wing), Taillight: LENS, BrakeLens: LENS, Undertray: deeper(UNDERTRAY, carbon.undertray),
    TailCore: CLEAR, ReverseLight: CLEAR, Optic: CLEAR, Headlight: CLEAR, Caliper: CLEAR, Tyre: rubber(BARE), BrakeRotor: rotor(BARE),
    Bumper: worn(PLASTIC, rain, dusty.blacks), Graphite: worn(BARE, rain, dusty.blacks), TipHousing: HOUSING, TipMetal: HOUSING, Soot: CLEAR, Slat: SLAT,
  };
  return { dressing: (material) => roadLit(material, dressings[material] ?? BARE), suit: suits.suit };
}
