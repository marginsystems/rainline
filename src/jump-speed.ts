import { JUMP } from '../sim/mirage/course.ts';
import { speedIn, type Units } from './units.ts';

export const JUMP_SPEED = { round: 10, kmhPerMetre: 3.6 } as const;

export const jumpSpeed = (units: Units): number => Math.ceil(speedIn(units, JUMP.clears * JUMP_SPEED.kmhPerMetre) / JUMP_SPEED.round) * JUMP_SPEED.round;

export const tooSlowText = (units: Units): string => `Too slow  ·  jump at ${jumpSpeed(units)} ${units === 'mph' ? 'mph' : 'km/h'}`;
