import { clamp, lerp, smoothstep } from '../math.ts';
import { STATION } from './course.ts';

export const RACE = { laps: 3, slowestPace: 14, player: -1 } as const;

export const PARADE = { speed: 39, leap: 57, gather: [1196, STATION.rampFrom - 50], settle: [STATION.rampTo, STATION.shoreFrom - 60] } as const;

export function paradeSpeed(station: number): number {
  return lerp(PARADE.speed, PARADE.leap, smoothstep(...PARADE.gather, station) * (1 - smoothstep(...PARADE.settle, station)));
}

export interface Runner {
  readonly seat: number;
  readonly distance: number;
  readonly speed: number;
  readonly returns: number;
}

export interface Standing {
  readonly seat: number;
  readonly place: number;
  readonly seconds: number;
  readonly gap: number;
  readonly crossed: boolean;
}

export interface RaceEnd {
  readonly seconds: number;
  step(runners: readonly Runner[], dt: number): boolean;
  standings(): readonly Standing[];
}

interface Entry {
  readonly seat: number;
  distance: number;
  returns: number;
  due: number;
  crossed: number | null;
}

const LEAST_MOVE = 1e-6;

const first = (a: Entry, b: Entry): number => (a.crossed ?? a.due) - (b.crossed ?? b.due) || b.distance - a.distance || a.seat - b.seat;

export function createRaceEnd(metres: number): RaceEnd {
  const entries = new Map<number, Entry>();
  let seconds = 0;
  return {
    get seconds() { return seconds; },
    step(runners, dt) {
      seconds += dt;
      let done = false;
      for (const { seat, distance, speed, returns } of runners) {
        const entry = entries.get(seat) ?? { seat, distance, returns, due: seconds, crossed: null }, moved = distance - entry.distance, carried = returns !== entry.returns;
        if (entry.crossed === null && distance >= metres) {
          entry.crossed = carried ? Math.max(entry.due, seconds) : seconds - dt * clamp((distance - metres) / Math.max(moved, LEAST_MOVE), 0, 1);
          done ||= seat === RACE.player;
        }
        entry.distance = distance;
        entry.returns = returns;
        entry.due = seconds + Math.max(0, metres - distance) / Math.max(speed, RACE.slowestPace);
        entries.set(seat, entry);
      }
      return done;
    },
    standings() {
      const order = [...entries.values()].sort(first), leader = order[0], best = leader ? leader.crossed ?? leader.due : 0;
      return order.map((entry, i) => {
        const at = entry.crossed ?? entry.due;
        return { seat: entry.seat, place: i + 1, seconds: at, gap: at - best, crossed: entry.crossed !== null };
      });
    },
  };
}
