import type { VenueId } from '../world/venue.ts';
import { readStorage, writeStorage } from '../page.ts';
import { createGuest } from './guest.ts';
import { createStandaloneArcade, isStandaloneSubdomain } from './owa-account.ts';

export const ARCADE = {
  global: 'OWA',
  boards: { world: 'malibu', coast: 'coast-highway', city: 'midnight-loop', beaver: 'beaver-run', mirage: 'mirage-coast' },
  raceSuffix: '-race',
  msPerSecond: 1000,
} as const satisfies { readonly global: string; readonly boards: Readonly<Record<VenueId, string>>; readonly raceSuffix: string; readonly msPerSecond: number };

export type ArcadeUnit = 'pts' | 'ms';

export interface ArcadeSdk {
  score(value: number, unit: ArcadeUnit, board: string): void;
}

export type ArcadeRun = 'solo' | 'race';

export const arcadeRunOf = (traffic: boolean, rivals: boolean): ArcadeRun | null => (traffic !== rivals ? null : rivals ? 'race' : 'solo');

export interface ArcadeScores {
  lap(seconds: number, kicks: number, run: ArcadeRun): void;
  drift(points: number, run: ArcadeRun): void;
}

export type PointsSource = 'drift' | 'kicks';

export const pointsSourceOf = (venue: VenueId): PointsSource => (venue === 'beaver' ? 'kicks' : 'drift');

const guest = createGuest({ read: readStorage, write: writeStorage });

export function readArcade(root: unknown): ArcadeSdk | null {
  if (typeof root !== 'object' || root === null) return null;
  const sdk: unknown = Reflect.get(root, ARCADE.global);
  if (typeof sdk === 'object' && sdk !== null) {
    const score: unknown = Reflect.get(sdk, 'score');
    if (typeof score === 'function') {
      return {
        score: (value, unit, board) => void Reflect.apply(score, sdk, [value, { unit, board }]),
      };
    }
  }
  if (isStandaloneSubdomain(root)) {
    return createStandaloneArcade(guest);
  }
  return null;
}

interface BoardBests {
  lap(seconds: number): void;
  points(value: number): void;
}

function createBoardBests(sdk: ArcadeSdk | null, board: string): BoardBests {
  let bestLapMs: number | null = null;
  let bestPoints = 0;
  return {
    lap(seconds) {
      const ms = Math.round(seconds * ARCADE.msPerSecond);
      if (sdk === null || ms <= 0 || (bestLapMs !== null && ms >= bestLapMs)) return;
      bestLapMs = ms;
      sdk.score(ms, 'ms', board);
    },
    points(value) {
      const whole = Math.round(value);
      if (sdk === null || whole <= bestPoints) return;
      bestPoints = whole;
      sdk.score(whole, 'pts', board);
    },
  };
}

export function createArcadeScores(sdk: ArcadeSdk | null, venue: VenueId): ArcadeScores {
  const board = ARCADE.boards[venue];
  const source = pointsSourceOf(venue);
  const bests: Readonly<Record<ArcadeRun, BoardBests>> = {
    solo: createBoardBests(sdk, board),
    race: createBoardBests(sdk, board + ARCADE.raceSuffix),
  };
  return {
    lap(seconds, kicks, run) {
      bests[run].lap(seconds);
      if (source === 'kicks') bests[run].points(kicks);
    },
    drift(value, run) {
      if (source === 'drift') bests[run].points(value);
    },
  };
}
