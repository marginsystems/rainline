import { IDLE_INPUT, moveAlongTrack, type CarInput, type CarState } from '../sim/car.ts';
import { createKeyboardDriver } from '../sim/circuit-driver.ts';
import type { Track } from '../sim/track.ts';
import { seededRandom } from './world/random.ts';

export type CaptureMode = 'drift' | 'drive' | 'wreck' | 'cruise' | 'lap' | null;

export const CAPTURE = {
  launchSeconds: 3.2,
  flickSeconds: 0.45,
  slideSeconds: 1.6,
  restSeconds: 1.4,
  wreckParkSeconds: 6.5,
  kickEverySeconds: 0.35,
  cruiseLateralGain: 0.06,
  cruiseHeadingGain: 1.6,
  maxStartKmh: 280,
  hitAfterSeconds: 1.5,
  gridMetres: 30,
} as const;

export const DRIFT_LAP = { seed: 5, reactionSeconds: 0.2, pace: 0.78, drifts: true, tapSeconds: 0.25, tapPastMetres: 0, stopSpeed: 0.5 } as const;

export function cruiseInput(lateral: number, headingError: number): CarInput {
  const steer = Math.max(-1, Math.min(1, -lateral * CAPTURE.cruiseLateralGain - headingError * CAPTURE.cruiseHeadingGain));
  return { ...IDLE_INPUT, throttle: 1, steer };
}

export function captureModeOf(search: string): CaptureMode {
  const mode = new URLSearchParams(search).get('capture');
  return mode === 'drift' || mode === 'drive' || mode === 'wreck' || mode === 'cruise' || mode === 'lap' ? mode : null;
}

export function captureStartMetres(search: string): number {
  const metres = Number(new URLSearchParams(search).get('at'));
  return Number.isFinite(metres) && metres > 0 ? metres : 0;
}

export const startsOnGrid = (search: string): boolean => captureStartMetres(search) === 0;

export function captureEndMetres(search: string): number | null {
  const metres = Number(new URLSearchParams(search).get('for'));
  return Number.isFinite(metres) && metres > 0 ? metres : null;
}

export function captureStartKmh(search: string): number {
  const speed = Number(new URLSearchParams(search).get('kmh'));
  return Number.isFinite(speed) && speed > 0 ? Math.min(speed, CAPTURE.maxStartKmh) : 0;
}

export function captureLead(search: string): number {
  const metres = Number(new URLSearchParams(search).get('lead'));
  return captureModeOf(search) !== null && Number.isFinite(metres) && metres > 0 ? metres : 0;
}

export const captureCounts = (search: string): boolean => captureModeOf(search) !== null && new URLSearchParams(search).get('count') === '1';

export function askedLaps(search: string): number | null {
  const laps = Math.floor(Number(new URLSearchParams(search).get('laps')));
  return laps > 0 && Number.isFinite(laps) ? laps : null;
}

export const raceLaps = (search: string, standard: number): number | null => askedLaps(search) ?? (captureModeOf(search) === null ? standard : null);

export function startAlong(car: CarState, track: Track, metres: number, search: string): void {
  const finishes = askedLaps(search) !== null;
  moveAlongTrack(car, track, finishes ? Math.min(metres, track.length - CAPTURE.gridMetres) : metres);
  if (finishes) car.distance += track.length;
}

export function startWhereAsked(car: CarState, track: Track, search: string): void {
  const metres = captureStartMetres(search);
  if (captureModeOf(search) === null && askedLaps(search) !== null && metres > 0) startAlong(car, track, metres, search);
}

export interface RoadCast {
  readonly traffic: boolean;
  readonly rivals: boolean;
}

export function roadCast(search: string, racing: boolean): RoadCast {
  const query = new URLSearchParams(search), wanted = query.get('race'), all = wanted === '1' || (wanted !== '0' && (racing || askedLaps(search) !== null));
  const read = (name: string): boolean => query.get(name) === '1' || (query.get(name) !== '0' && all);
  return { traffic: read('traffic'), rivals: read('rivals') };
}

export const STAGED_HITS = ['rub', 'quarter', 'door', 'nose'] as const;
export const STAGED_LOOKS = ['ahead', 'beside'] as const;
export type StagedKind = (typeof STAGED_HITS)[number] | (typeof STAGED_LOOKS)[number];

export interface StagedHit {
  readonly kind: StagedKind;
  readonly seat: number;
  readonly after: number;
  readonly every: number;
}

export function stagedHit(search: string): StagedHit | null {
  const query = new URLSearchParams(search), kind = [...STAGED_HITS, ...STAGED_LOOKS].find((name) => name === query.get('hit')), seat = Number(query.get('hitseat') ?? 0), after = Number(query.get('hitat') ?? CAPTURE.hitAfterSeconds), every = Number(query.get('hitevery') ?? 0);
  return kind ? { kind, seat: seat > 0 ? Math.floor(seat) : 0, after: after > 0 ? after : 0, every: every > 0 ? every : 0 } : null;
}

export function captureInput(seconds: number): CarInput {
  if (seconds < CAPTURE.launchSeconds) return { ...IDLE_INPUT, throttle: 1 };
  const cycle = CAPTURE.flickSeconds + CAPTURE.slideSeconds + CAPTURE.restSeconds;
  const since = seconds - CAPTURE.launchSeconds;
  const phase = since % cycle;
  const steer = Math.floor(since / cycle) % 2 === 0 ? 1 : -1;
  if (phase < CAPTURE.flickSeconds) return { ...IDLE_INPUT, throttle: 1, steer, handbrake: true };
  if (phase < CAPTURE.flickSeconds + CAPTURE.slideSeconds) return { ...IDLE_INPUT, throttle: 1, steer: steer * 0.6, boost: true };
  return { ...IDLE_INPUT, throttle: 0.8 };
}

export function createDriftLap(track: Track): (car: CarState, dt: number) => CarInput {
  const drive = createKeyboardDriver(track, { ...DRIFT_LAP, random: seededRandom(DRIFT_LAP.seed) });
  return (car, dt) => {
    const input = drive(car, dt);
    if (car.distance < track.length) return input;
    return { ...input, throttle: 0, handbrake: false, brake: car.speed > DRIFT_LAP.stopSpeed ? 1 : 0 };
  };
}
