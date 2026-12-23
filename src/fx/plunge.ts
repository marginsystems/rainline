import { between, type Random } from '../world/random.ts';
import type { Particles } from './particles.ts';
import { VAPOUR_TILE } from './vehicle-vapour.ts';

export const PLUNGE = {
  sea: -6.95,
  drops: 190,
  mist: 64,
  reach: [1.1, 2.5],
  out: [1.2, 7],
  up: [4, 13.5],
  dropLife: [0.5, 1.25],
  dropSize: [0.16, 0.05],
  dropColour: [0.62, 0.72, 0.8],
  mistUp: [2.4, 8.5],
  mistLife: [0.7, 1.5],
  mistSize: [1.1, 4.6],
  mistColour: [0.52, 0.58, 0.63],
  mistAlpha: 0.34,
  loud: 1,
} as const;

export interface Falling {
  readonly sunk: number;
  readonly rescued: boolean;
}

export interface PlungeSite {
  readonly smoke: Pick<Particles, 'spawn' | 'ground'>;
  readonly random: Random;
  splash(volume: number): void;
  veil(on: boolean): void;
  back(): void;
}

export interface Plunge {
  step(ride: Falling, at: { readonly x: number; readonly z: number; readonly yaw: number }): void;
}

export function createPlunge({ smoke, random, splash, veil, back }: PlungeSite): Plunge {
  let under = false;
  const crown = ({ x, z, yaw }: { readonly x: number; readonly z: number; readonly yaw: number }): void => {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (let i = 0; i < PLUNGE.drops + PLUNGE.mist; i++) {
      const mist = i >= PLUNGE.drops, turn = random() * Math.PI * 2, across = Math.cos(turn), along = Math.sin(turn), speed = between(random, ...PLUNGE.out) * (mist ? 0.5 : 1), up = mist ? PLUNGE.mistUp : PLUNGE.up, life = mist ? PLUNGE.mistLife : PLUNGE.dropLife;
      const side = across * PLUNGE.reach[0], ahead = along * PLUNGE.reach[1];
      smoke.spawn({
        x: x + side * cos + ahead * sin, y: PLUNGE.sea, z: z - side * sin + ahead * cos,
        vx: (across * cos + along * sin) * speed, vy: between(random, up[0], up[1]), vz: (along * cos - across * sin) * speed,
        life: between(random, life[0], life[1]),
        startSize: mist ? PLUNGE.mistSize[0] : PLUNGE.dropSize[0], endSize: mist ? PLUNGE.mistSize[1] : PLUNGE.dropSize[1],
        colour: mist ? PLUNGE.mistColour : PLUNGE.dropColour, alpha: mist ? PLUNGE.mistAlpha : 1, tile: VAPOUR_TILE.spray, floor: PLUNGE.sea,
      });
    }
  };
  const surface = (): void => {
    smoke.ground = 0;
    if (under) veil(false);
    under = false;
  };
  return {
    step(ride, at) {
      if (ride.rescued) {
        surface();
        back();
        return;
      }
      if (ride.sunk <= 0) {
        surface();
        return;
      }
      if (under) return;
      under = true;
      smoke.ground = PLUNGE.sea;
      crown(at);
      splash(PLUNGE.loud);
      veil(true);
    },
  };
}
