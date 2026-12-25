import { RACE } from '../../sim/mirage/race-end.ts';
import type { Racer } from '../hud/results-panel.ts';
import { paintById } from './car-model.ts';
import { rivalLabel } from './rival-fleet.ts';

export const playerRacer = (paint: string): Racer => ({ seat: RACE.player, name: 'You', swatch: paintById(paint).swatch, mine: true });

export function rivalRacer(seat: number): Racer {
  return { seat, ...rivalLabel(seat), mine: false };
}
