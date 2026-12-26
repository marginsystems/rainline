import { make } from './dom.ts';
import { createSwapText } from './swap-text.ts';

export type ToastTone = 'good' | 'best' | 'bad';

export const CALLOUTS = {
  toastSeconds: 2.2,
  countdownSeconds: 0.9,
  announceSeconds: 1.9,
} as const;

export interface DriftView {
  readonly driftPoints: number;
  readonly driftMultiplier: number;
  readonly driftActive: boolean;
  readonly wrongWay?: boolean;
}

export interface Callouts {
  readonly element: HTMLElement;
  readonly countdownElement: HTMLElement;
  readonly announceElement: HTMLElement;
  write(view: DriftView, racing: boolean): void;
  toast(text: string, tone: ToastTone): void;
  countdown(text: string, seconds?: number): void;
  announce(text: string): void;
  clear(): void;
}

export function createCallouts(touch: boolean, ...below: readonly HTMLElement[]): Callouts {
  const element = make('div', 'callouts');
  const drift = make('div', 'drift'), points = make('span', 'drift-points', '0'), times = createSwapText('drift-times', '×1');
  drift.append(points, times.element);
  const wrongWay = make('div', 'wrong-way', touch ? 'Wrong way. Tap reset.' : 'Wrong way. Press R to reset.');
  const toast = createSwapText('toast'), countdown = createSwapText('countdown'), announced = createSwapText('countdown words');
  toast.element.setAttribute('role', 'status');
  element.append(drift, wrongWay, toast.element, ...below);
  let shown = '0', toastTimer = 0, countdownTimer = 0, announceTimer = 0, toasting = false, called = false;
  const shade = (): void => { element.classList.toggle('on', toasting || called); };
  const say = (text: string): void => {
    toasting = text !== '';
    toast.set(text);
    shade();
  };
  const count = (text: string): void => {
    countdown.set(text);
    countdown.element.classList.toggle('on', text !== '');
  };
  const call = (drifting: boolean, wrong: boolean): void => {
    called = drifting || wrong;
    drift.classList.toggle('on', drifting && !wrong);
    wrongWay.classList.toggle('on', wrong);
    shade();
  };
  return {
    element,
    countdownElement: countdown.element,
    announceElement: announced.element,
    write(view, racing) {
      call(view.driftActive && racing, Boolean(view.wrongWay) && racing);
      if (!view.driftActive) return;
      times.set(`×${view.driftMultiplier}`);
      const next = Math.round(view.driftPoints).toLocaleString('en-US');
      if (next === shown) return;
      shown = next;
      points.textContent = next;
    },
    toast(text, tone) {
      toast.element.dataset['tone'] = tone;
      say(text);
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => say(''), CALLOUTS.toastSeconds * 1000);
    },
    countdown(text, seconds = CALLOUTS.countdownSeconds) {
      count(text);
      window.clearTimeout(countdownTimer);
      countdownTimer = window.setTimeout(() => count(''), seconds * 1000);
    },
    announce(text) {
      announced.set(text);
      window.clearTimeout(announceTimer);
      announceTimer = window.setTimeout(() => announced.set(''), CALLOUTS.announceSeconds * 1000);
    },
    clear() {
      window.clearTimeout(toastTimer);
      window.clearTimeout(countdownTimer);
      window.clearTimeout(announceTimer);
      say('');
      count('');
      announced.set('');
      call(false, false);
    },
  };
}
