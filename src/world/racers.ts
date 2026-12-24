import { RACE } from '../../sim/mirage/race-end.ts';
import type { Racer } from '../hud/results-panel.ts';
import { paintById } from './car-model.ts';
import { fleetCar } from './rival-fleet.ts';

export const playerRacer = (paint: string): Racer => ({ seat: RACE.player, name: 'You', swatch: paintById(paint).swatch, mine: true });

export function rivalRacer(seat: number): Racer {
  const { id, paint } = fleetCar(seat);
  return { seat, name: id.charAt(0).toUpperCase() + id.slice(1), swatch: `#${(paint?.colour ?? 0).toString(16).padStart(6, '0')}`, mine: false };
}
