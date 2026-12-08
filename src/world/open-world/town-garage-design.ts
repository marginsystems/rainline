import type { SurfaceName } from '../surfaces.ts';
import type { Roof } from './town-architecture.ts';

export interface GarageDesign {
  readonly height: number;
  readonly roof: Roof;
  readonly rise: number;
  readonly eave: number;
  readonly roofFinish: SurfaceName;
  readonly cladding: 'stucco' | 'brick' | 'facade';
  readonly wall: number;
  readonly roofColour: number;
  readonly trim: number;
  readonly canopy: number;
  readonly front: readonly [string, string];
  readonly sign: readonly [string, string];
}

const GARAGE_DESIGNS = {
  canyon: {
    height: 5.0, roof: 'roof', rise: 2.32, eave: 0.56, roofFinish: 'guardrail',
    cladding: 'facade', wall: 0xd6c0a2, roofColour: 0x69635b, trim: 0x5c6251, canopy: 1.85,
    front: ['LATIGO MOTOR', 'SERVICE  /  TIRES  /  ALIGNMENT'], sign: ['#3c4940', '#eee1be'],
  },
  beach: {
    height: 4.9, roof: 'hip-roof', rise: 2.18, eave: 0.52, roofFinish: 'tiles',
    cladding: 'stucco', wall: 0xe3c9ae, roofColour: 0x9c5f4a, trim: 0x536b66, canopy: 1.66,
    front: ['SURFRIDER', 'COASTAL AUTO  /  SERVICE'], sign: ['#d4b790', '#3a5856'],
  },
  downtown: {
    height: 5.9, roof: 'shed-roof', rise: 0.94, eave: 0.32, roofFinish: 'guardrail',
    cladding: 'brick', wall: 0xb8846d, roofColour: 0x5c5f5d, trim: 0x44514e, canopy: 1.37,
    front: ['MAIN STREET', 'AUTOMOTIVE  /  ELECTRICAL'], sign: ['#405756', '#ebdfbd'],
  },
  harbor: {
    height: 5.32, roof: 'shed-roof', rise: 1.72, eave: 0.45, roofFinish: 'guardrail',
    cladding: 'facade', wall: 0xa6b4b3, roofColour: 0x5f6d71, trim: 0x4d616d, canopy: 1.98,
    front: ['HARBOR WORKS', 'FLEET  /  MARINE SERVICE'], sign: ['#334956', '#dbdfc8'],
  },
} as const satisfies Record<string, GarageDesign>;

export function garageDesign(id: string): GarageDesign {
  return GARAGE_DESIGNS[id as keyof typeof GARAGE_DESIGNS] ?? GARAGE_DESIGNS.downtown;
}
