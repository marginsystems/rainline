import type { LoopSound } from '../audio/sounds.ts';
import type { LampLine } from './car-coat.ts';
import type { Ink, Livery } from './car-livery.ts';
import type { PlainPaint } from './car-paint.ts';
import type { CraftFit } from './craft-kit.ts';
import type { FinCut } from './rival-fins.ts';

export interface FleetCar {
  readonly id: string;
  readonly file: string;
  readonly paint: PlainPaint | null;
  readonly engine: LoopSound;
  readonly tail?: LampLine;
  readonly fins?: FinCut;
  readonly craft?: CraftFit;
}

export const START_NUMBER = '27';

const SILVER: Ink = { colour: 0xb0b1b2, metalness: 0.3, roughness: 0.42, tone: 0 };
const COAL: Ink = { colour: 0x121315, metalness: 0.2, roughness: 0.26, tone: 0 };

const RACE_SILVER: Livery = {
  seed: 0,
  grain: 1,
  inks: [SILVER, COAL, COAL, COAL, COAL],
  layers: [],
  marks: [
    { mark: 'number', face: 'side', centre: [0.16, 0.545], width: 0.4, turn: 0, ink: 1 },
    { mark: 'olio', face: 'side', centre: [-2, 0.66], width: 0.34, turn: 0, ink: 1 },
    { mark: 'number', face: 'deck', centre: [0.44, 1.18], width: 0.25, turn: Math.PI, ink: 1 },
  ],
};

const STRADA: FleetCar = { id: 'strada', file: 'models/rival.bin', paint: null, engine: 'far-rival-ostro-loop' };

const OSTRO: FleetCar = {
  id: 'ostro', file: 'models/rival-ostro.bin', paint: { colour: 0x0c6837, metalness: 0.58, roughness: 0.22 },
  engine: 'far-rival-ostro-loop', tail: { from: [0.42, 0.7, -2.06], to: [0.88, 0.8, -1.86] },
  fins: { wide: 0.6, along: [-1.46, -2.18], low: 0.103, high: [0.2225, 0.19], bend: 1.3 },
  craft: { fins: [0.1, -0.15, 0], canards: [-0.06, 0, 0], jet: [0, 0.03, -0.12], leaves: [[0, -0.12], [0, 0], [0, 0], [0, 0]], doors: [0, 0.045] },
};

const PONENTE: FleetCar = {
  id: 'ponente', file: 'models/rival-ponente.bin', paint: { ...SILVER, wrap: RACE_SILVER },
  engine: 'far-rival-ponente-loop', tail: { from: [0, 0.785, -2.36], to: [0.73, 0.74, -2.33] },
  craft: { fins: [0.12, -0.15, 0], canards: [-0.03, -0.035, 0.03], intakes: [-0.06, -0.06, 0], jet: [0, 0.1, -0.24], leaves: [[0.065, 0], [0.065, 0], [-0.022, 0], [-0.055, 0]], visor: [0, -0.019] },
};

const LIBECCIO: FleetCar = {
  id: 'libeccio', file: 'models/rival-libeccio.bin', paint: { colour: 0x8f0a0e, metalness: 0.3, roughness: 0.21 },
  engine: 'far-rival-libeccio-loop', tail: { from: [0.46, 0.78, -2.09], to: [0.74, 0.78, -2.04] },
  fins: {
    wide: 0.5, along: [-1.46, -2.15], low: 0.12, high: [0.346, 0], bend: 1.45, side: 0.42,
    outside: { edge: [[-1.7, 0.125], [-1.9, 0.152], [-2.04, 0.172]], back: -2.03 },
  },
  craft: { fins: [0.02, -0.14, 0], canards: [-0.03, 0, 0.03], intakes: [-0.05, 0, 0], jet: [0, 0.02, -0.12], floats: [-0.07, 0, 0] },
};

export const FLEET: readonly FleetCar[] = [OSTRO, LIBECCIO, PONENTE];

export const fleetCar = (seat: number): FleetCar => FLEET[seat] ?? STRADA;

export function rivalLabel(seat: number): { readonly name: string; readonly swatch: string } {
  const { id, paint } = fleetCar(seat);
  return { name: id.charAt(0).toUpperCase() + id.slice(1), swatch: `#${(paint?.colour ?? 0).toString(16).padStart(6, '0')}` };
}
