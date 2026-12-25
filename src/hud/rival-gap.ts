import { ROAD_CALLS } from '../../sim/mirage/road-calls.ts';
import { courseText, lengthText, type Units } from '../units.ts';
import { rivalLabel } from '../world/rival-fleet.ts';
import type { MapRival } from './course-map.ts';
import { make } from './dom.ts';
import { createSwapText } from './swap-text.ts';

const GAP = { longMetres: 1000 } as const;

export interface RivalGap {
  readonly element: HTMLElement;
  write(rivals: readonly MapRival[], place: number, distance: number, units: Units): void;
}

export function rivalToWatch(rivals: readonly MapRival[], place: number): MapRival | null {
  if (!rivals.length) return null;
  const order = [...rivals].sort((a, b) => b.distance - a.distance);
  return order[Math.max(0, place - 2)] ?? null;
}

export function gapText(metres: number, units: Units): string {
  const gap = Math.abs(metres);
  if (gap <= ROAD_CALLS.passMargin) return 'Alongside';
  const text = gap < GAP.longMetres ? lengthText(units, gap) : courseText(units, gap);
  return `${text} ${metres > 0 ? 'ahead' : 'behind'}`;
}

export function createRivalGap(): RivalGap {
  const element = make('div', 'rival-gap drive-block'), chip = make('span', 'rival-chip');
  const name = createSwapText('rival-name'), gap = make('span', 'rival-distance');
  chip.setAttribute('aria-hidden', 'true');
  element.append(chip, name.element, gap);
  let seat: number | null = null, shown = '';
  return {
    element,
    write(rivals, place, distance, units) {
      const rival = rivalToWatch(rivals, place);
      if (!rival) {
        if (seat !== null) element.classList.remove('on');
        seat = null;
        return;
      }
      if (rival.seat !== seat) {
        seat = rival.seat;
        const label = rivalLabel(seat);
        chip.style.setProperty('--paint', label.swatch);
        name.set(label.name);
        element.classList.add('on');
      }
      const next = gapText(rival.distance - distance, units);
      if (next === shown) return;
      shown = next;
      gap.textContent = next;
    },
  };
}
