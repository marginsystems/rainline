import type { Standing } from '../../sim/mirage/race-end.ts';
import { placeText } from '../../sim/mirage/road-calls.ts';
import { drawControls } from './controls-list.ts';
import { make, makeButton, moveIndex } from './dom.ts';
import { createFreshPress, type FreshPress } from './fresh-press.ts';
import { clockText } from './race-readout.ts';
import { createSwapText, type SwapText } from './swap-text.ts';

export type ResultsChoice = 'again' | 'lobby';

const CHOICES: readonly (readonly [ResultsChoice, string, string])[] = [['again', 'Race again', 'primary'], ['lobby', 'Back to lobby', 'secondary']];
const MINUTE = 60;

export interface Racer {
  readonly seat: number;
  readonly name: string;
  readonly swatch: string;
  readonly mine: boolean;
}

export interface ResultsView {
  readonly place: number;
  readonly seconds: number;
  readonly bestLap: number | null;
  readonly bestDrift: number;
  readonly racers: readonly Racer[];
  readonly standings: readonly Standing[];
}

export interface ResultsPanel {
  readonly element: HTMLElement;
  show(view: ResultsView): void;
  order(standings: readonly Standing[]): void;
  arm(on: boolean): void;
  move(step: -1 | 1): void;
  press(): void;
  onPick(handler: (choice: ResultsChoice) => void): void;
}

export function gapText({ place, seconds, gap, crossed }: Standing): string {
  if (place === 1) return clockText(seconds);
  if (gap >= MINUTE) return `+${clockText(gap)}`;
  return `+${gap.toFixed(crossed ? 3 : 1)}`;
}

interface Row {
  readonly element: HTMLElement;
  readonly gap: SwapText;
  readonly name: string;
}

function drawRow({ name, swatch, mine }: Racer): Row {
  const element = make('li', mine ? 'result-row mine' : 'result-row'), car = make('div', 'result-car'), chip = make('span', 'result-chip'), gap = createSwapText('result-gap');
  chip.style.setProperty('--paint', swatch);
  car.append(chip, make('span', 'result-name', name), gap.element);
  element.append(car);
  return { element, gap, name };
}

export function createResultsPanel(fresh: FreshPress = createFreshPress(window)): ResultsPanel {
  const element = make('section', 'menu results'), title = make('h2', 'menu-title'), facts = make('dl', 'result-facts'), list = make('div', 'result-order'), spots = make('div', 'result-spots'), cars = make('ul', 'result-cars'), actions = make('div', 'result-actions');
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Race results');
  spots.setAttribute('aria-hidden', 'true');
  const handlers: ((choice: ResultsChoice) => void)[] = [], rows = new Map<number, Row>();
  let armed = false, at = 0;
  const values = ['Total time', 'Best lap', 'Best drift'].map((label) => {
    const fact = make('div', 'result-fact'), value = make('dd', '');
    fact.append(make('dt', '', label), value);
    facts.append(fact);
    return value;
  });
  const pick = (index: number): void => {
    const choice = CHOICES[index]?.[0];
    if (armed && choice) for (const handler of handlers) handler(choice);
  };
  const look = (index: number): void => {
    at = index;
    buttons[index]?.focus();
  };
  const buttons = CHOICES.map(([, label, className], index) => {
    const button = makeButton({ className, label, text: label }, () => {
      if (fresh.take()) pick(index);
      else look(0);
    });
    button.addEventListener('focus', () => { at = index; });
    button.addEventListener('keydown', (event) => {
      const next = moveIndex(event.key, index, CHOICES.length), presses = event.key === 'Enter' || event.key === ' ';
      if (next === null && !presses) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (next === null) pick(index);
      else look(next);
    });
    button.addEventListener('keyup', (event) => { if (event.key === ' ') event.preventDefault(); });
    return button;
  });
  list.append(spots, cars);
  actions.append(...buttons);
  element.append(title, facts, list, actions, drawControls('keys', [{ keys: ['Enter'], action: 'Race again' }, { keys: ['Esc'], action: 'Back to lobby' }]));

  function order(standings: readonly Standing[]): void {
    for (const standing of standings) {
      const row = rows.get(standing.seat), text = gapText(standing);
      if (!row) continue;
      row.gap.set(text);
      row.element.classList.toggle('due', !standing.crossed);
      row.element.style.setProperty('--at', String(standing.place - 1));
      row.element.setAttribute('aria-label', `${placeText(standing.place)}, ${row.name}, ${text}`);
    }
  }

  return {
    element,
    show({ place, seconds, bestLap, bestDrift, racers, standings }) {
      title.textContent = `${placeText(place)} of ${standings.length}`;
      [clockText(seconds), clockText(bestLap ?? seconds), bestDrift.toLocaleString('en-US')].forEach((text, i) => { const value = values[i]; if (value) value.textContent = text; });
      rows.clear();
      for (const racer of racers) rows.set(racer.seat, drawRow(racer));
      element.style.setProperty('--field', String(standings.length));
      spots.replaceChildren(...standings.map((_, i) => make('span', '', String(i + 1))));
      cars.replaceChildren(...[...rows.values()].map((row) => row.element));
      order(standings);
      standings.forEach(({ seat, place: row }) => rows.get(seat)?.element.style.setProperty('--late', String(row)));
      void element.offsetWidth;
    },
    order,
    arm(on) {
      armed = on;
      element.inert = !on;
      if (!on) return;
      fresh.begin();
      look(0);
    },
    move(step) { if (armed) look((at + step + CHOICES.length) % CHOICES.length); },
    press() { pick(at); },
    onPick(handler) { handlers.push(handler); },
  };
}
