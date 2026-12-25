import { STATION } from '../../sim/mirage/course.ts';
import { clamp } from '../../sim/math.ts';
import { jumpSpeed } from '../jump-speed.ts';
import { lengthText, speedIn, speedUnit, type Units } from '../units.ts';
import { stepSpring, UI_SPRINGS, type SpringState } from '../ui-spring.ts';
import { make } from './dom.ts';
import { shape } from './svg.ts';
import { createSwapText } from './swap-text.ts';

export const JUMP_GUIDE = { approach: 230, digits: 3 } as const;

export interface JumpGuide {
  readonly element: HTMLElement;
  update(station: number | null, speedKmh: number, units: Units, dt: number): void;
}

export function metresToJump(station: number | null): number | null {
  if (station === null) return null;
  const left = STATION.rampTo - station;
  return left > 0 && left <= JUMP_GUIDE.approach ? left : null;
}

export function createJumpGuide(): JumpGuide {
  const element = make('div', 'jump-guide drive-block');
  const sign = shape('svg', { viewBox: '0 0 32 24', 'aria-hidden': 'true' });
  sign.append(
    shape('path', { class: 'ramp', d: 'M2 20h13v-6zM24 20h6v-6h-6z' }),
    shape('path', { class: 'flight', d: 'M3 13 Q16 1 28 8 M23 10l5-2-2-5' }),
    shape('path', { class: 'check', d: 'M5 12l7 7L26 5' }),
  );
  const words = make('div', 'jump-words'), distance = make('span', 'jump-distance');
  const target = createSwapText('jump-target'), rail = make('div', 'jump-rail');
  words.append(distance, target.element);
  element.append(sign, words, rail);
  const speed: SpringState = { x: 0, v: 0 };
  let shown = '', running = false;
  return {
    element,
    update(station, speedKmh, units, dt) {
      const left = metresToJump(station);
      if (left === null) {
        if (running) element.classList.remove('on');
        running = false;
        return;
      }
      const goal = jumpSpeed(units), fraction = clamp(speedIn(units, speedKmh) / goal, 0, 1);
      if (!running) {
        running = true;
        speed.x = fraction;
        speed.v = 0;
        element.classList.add('on');
      }
      stepSpring(speed, fraction, UI_SPRINGS.snappy, dt);
      rail.style.setProperty('--speed', clamp(speed.x, 0, 1).toFixed(JUMP_GUIDE.digits));
      const range = left < 1 ? 'Jump' : 'Jump in ' + lengthText(units, left);
      if (shown !== range) {
        shown = range;
        distance.textContent = range;
      }
      target.set(`${goal}+ ${speedUnit(units)}`);
      element.classList.toggle('ready', fraction >= 1);
    },
  };
}
