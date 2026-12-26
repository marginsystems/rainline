import type { ForkSide } from '../../sim/mirage/craft-calls.ts';
import { make } from './dom.ts';
import { shape } from './svg.ts';

export const WAY_WORDS = { left: 'Air and sea', right: 'Bridge jump', tip: ['Space + steer', 'Drift + steer'], rolls: 'Barrel roll' } as const;

export interface WayHints {
  readonly element: HTMLElement;
  write(side: ForkSide | null, tip: boolean): void;
}

export function createWayHints(touch: boolean): WayHints {
  const element = make('div', 'way-hints'), fork = make('div', 'way-hint fork'), tip = make('div', 'way-hint tip');
  const sign = shape('svg', { class: 'fork-sign', viewBox: '0 0 40 40', 'aria-hidden': 'true' });
  sign.append(shape('path', { class: 'stem', d: 'M20 38V27' }), shape('path', { class: 'arm left', d: 'M20 27C20 17 9 17 8 5M3 10L8 4L13 10' }), shape('path', { class: 'arm right', d: 'M20 27C20 17 31 17 32 5M27 10L32 4L37 10' }));
  fork.append(make('span', 'fork-side left', WAY_WORDS.left), sign, make('span', 'fork-side right', WAY_WORDS.right));
  tip.append(make('span', 'tip-keys', WAY_WORDS.tip[touch ? 1 : 0]), make('span', '', WAY_WORDS.rolls));
  element.append(fork, tip);
  let shown = '';
  return {
    element,
    write(side, tipping) {
      const next = `${side ?? ''}${tipping ? ' tip' : ''}`;
      if (next === shown) return;
      shown = next;
      fork.classList.toggle('on', side !== null);
      if (side) fork.dataset['side'] = side;
      tip.classList.toggle('on', tipping);
    },
  };
}
