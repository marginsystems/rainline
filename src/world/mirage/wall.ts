import { clamp, lerp } from '../../../sim/math.ts';
import { roadLift, STATION } from '../../../sim/mirage/course.ts';
import { gradientNoise, rolling } from './field-noise.ts';
import { LAND, terraced } from './ground-plan.ts';

export const ROCK_WALL = { low: 5.2, high: 9.6, turns: 0.021, lip: 0.9, walls: [1872, 930] } as const;

const wallNoise = rolling(gradientNoise(5), 3);

export function wallTop(station: number): number {
  if (terraced(station)) return LAND.terraceTop;
  return lerp(ROCK_WALL.low, ROCK_WALL.high, clamp(0.5 + wallNoise(station * ROCK_WALL.turns, 3.3) * 0.9, 0, 1));
}

export const walled = (station: number): boolean => !terraced(station) && (station > ROCK_WALL.walls[0] || station < STATION.tunnelFrom || station > STATION.tunnelTo && station < ROCK_WALL.walls[1]);

export const bankTop = (station: number): number => wallTop(station) - ROCK_WALL.lip + roadLift(station);
