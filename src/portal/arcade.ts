import type { VenueId } from '../world/venue.ts';
import { createStandaloneArcade, getStandaloneUser, isStandaloneSubdomain } from './owa-account.ts';

export const ARCADE = {
  global: 'OWA',
  boards: { world: 'malibu', coast: 'coast-highway', city: 'midnight-loop', beaver: 'beaver-run', mirage: 'mirage-coast' },
  msPerSecond: 1000,
} as const satisfies { readonly global: string; readonly boards: Readonly<Record<VenueId, string>>; readonly msPerSecond: number };

export type ArcadeUnit = 'pts' | 'ms';

export interface ArcadeSdk {
  score(value: number, unit: ArcadeUnit, board: string): void;
}

export interface ArcadeScores {
  lap(seconds: number, kicks: number): void;
  drift(points: number): void;
}

export type PointsSource = 'drift' | 'kicks';

export const pointsSourceOf = (venue: VenueId): PointsSource => (venue === 'beaver' ? 'kicks' : 'drift');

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
    return createStandaloneArcade(() => getStandaloneUser() !== null);
  }
  return null;
}

export function createArcadeScores(sdk: ArcadeSdk | null, venue: VenueId): ArcadeScores {
  const board = ARCADE.boards[venue];
  const source = pointsSourceOf(venue);
  let bestLapMs: number | null = null;
  let bestPoints = 0;
  const points = (value: number): void => {
    const whole = Math.round(value);
    if (sdk === null || whole <= bestPoints) return;
    bestPoints = whole;
    sdk.score(whole, 'pts', board);
  };
  return {
    lap(seconds, kicks) {
      const ms = Math.round(seconds * ARCADE.msPerSecond);
      if (sdk !== null && ms > 0 && (bestLapMs === null || ms < bestLapMs)) {
        bestLapMs = ms;
        sdk.score(ms, 'ms', board);
      }
      if (source === 'kicks') points(kicks);
    },
    drift(value) {
      if (source === 'drift') points(value);
    },
  };
}
