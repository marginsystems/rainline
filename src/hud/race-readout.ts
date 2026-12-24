import { formatLapTime } from '../../sim/race.ts';
import { stepSpring, UI_SPRINGS, type SpringState } from '../ui-spring.ts';
import { make } from './dom.ts';
import { createSwapText } from './swap-text.ts';

export interface RacePlace {
  readonly now: number;
  readonly field: number;
}

export interface LapView {
  readonly lap: number;
  readonly laps?: number | null;
  readonly lapSeconds: number;
  readonly lastLap: number | null;
  readonly bestLap: number | null;
  readonly place?: RacePlace | null;
}

export interface ScoreView {
  readonly total: number;
  readonly bestDrift: number;
  readonly driftActive: boolean;
}

export const lapNow = ({ lap, laps }: Pick<LapView, 'lap' | 'laps'>): number => Math.min(Math.max(1, lap), laps ?? Number.POSITIVE_INFINITY);

export const lapCount = ({ laps }: Pick<LapView, 'laps'>): string => (laps ? `/${laps}` : '');

export const clockText = (seconds: number): string => formatLapTime(seconds).replace(/^0(?=\d:)/, '');

export function bestText({ lastLap, bestLap }: Pick<LapView, 'lastLap' | 'bestLap'>): string {
  if (bestLap === null) return '';
  const behind = lastLap === null ? 0 : lastLap - bestLap;
  return `Best ${clockText(bestLap)}${behind > 0 ? `  +${behind.toFixed(3)}` : ''}`;
}

export const scoreMatters = ({ total, driftActive }: ScoreView): boolean => total > 0 || driftActive;

export const bestDriftText = (label: string, best: number): string => (best > 0 ? `${label} ${best.toLocaleString('en-US')}` : '');

export interface LapReadout {
  readonly element: HTMLElement;
  write(view: LapView): void;
}

export function createLapReadout(): LapReadout {
  const element = make('div', 'readout lap');
  const title = make('div', 'readout-label'), lap = createSwapText('lap-number', '1'), laps = createSwapText('lap-count');
  title.append('Lap ', lap.element, laps.element);
  const now = make('div', 'readout-value', clockText(0)), best = createSwapText('readout-label best');
  const place = make('div', 'place'), placeNow = createSwapText('place-now'), field = createSwapText('place-field');
  place.append(placeNow.element, field.element);
  element.append(place, title, now, best.element);
  let shown = clockText(0);
  return {
    element,
    write(view) {
      lap.set(String(lapNow(view)));
      laps.set(lapCount(view));
      best.set(bestText(view));
      place.classList.toggle('on', Boolean(view.place));
      if (view.place) {
        placeNow.set(String(view.place.now));
        field.set(`/${view.place.field}`);
      }
      const next = clockText(view.lapSeconds);
      if (next === shown) return;
      shown = next;
      now.textContent = next;
    },
  };
}

export interface ScoreReadout {
  readonly element: HTMLElement;
  readonly total: HTMLElement;
  setLabel(label: string): void;
  roll(view: ScoreView, dt: number): void;
  write(view: ScoreView): void;
}

export function createScoreReadout(firstLabel: string): ScoreReadout {
  const element = make('div', 'readout score'), total = make('div', 'readout-value', '0'), best = createSwapText('readout-label best');
  element.append(make('div', 'readout-label', 'Score'), total, best.element);
  const rolled: SpringState = { x: 0, v: 0 };
  let label = firstLabel, shown = '0';
  return {
    element,
    total,
    setLabel(next) { label = next; },
    roll(view, dt) { stepSpring(rolled, view.total, UI_SPRINGS.smooth, dt); },
    write(view) {
      element.classList.toggle('on', scoreMatters(view));
      best.set(bestDriftText(label, view.bestDrift));
      const next = Math.max(0, Math.round(rolled.x)).toLocaleString('en-US');
      if (next === shown) return;
      shown = next;
      total.textContent = next;
    },
  };
}
